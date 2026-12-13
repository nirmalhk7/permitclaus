"""Build compressed SF profiles from BBBike outlines and Kabasares' 2 m surface."""
import gzip
import json
import re
import sys
from collections import defaultdict
from math import floor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import shapes
from rasterio.warp import reproject, Resampling
import shapely as geo

# Aligned local grid, approximately 2 m per pixel at San Francisco.
west, north = -122.545, 37.875
dx, dy = 1/44000, 1/55500
transform = rasterio.Affine(dx, 0, west, 0, -dy, north)
surface = np.zeros((11100,9240), dtype='float32')
with rasterio.open(sys.argv[2]) as src:
    reproject(rasterio.band(src,1), surface, dst_transform=transform,
              dst_crs="EPSG:4326", dst_nodata=0, resampling=Resampling.nearest)


def coordinates(poly):
    return [[round(west+x*dx,7),round(north-y*dy,7)] for x,y in list(poly.exterior.coords)[:-1]]


def profile(poly, tags):
    left,top,right,bottom = poly.bounds
    x,y = max(0,int(left)),max(0,int(top))
    if right > surface.shape[1] or bottom > surface.shape[0] or left<0 or top<0 or poly.area<3:
        return
    values = surface[y:int(bottom)+1,x:int(right)+1]
    rows,cols = np.indices(values.shape)
    mask = geo.contains_xy(poly,cols+x+0.5,rows+y+0.5) & (values>2) & (values<400)
    samples = np.sort(values[mask])
    mapped = re.fullmatch(r'(\d+(?:\.\d+)?)\s*(m|ft)?',tags.get('height',''))
    height = float(mapped[1]) * (0.3048 if mapped[2]=='ft' else 1) if mapped else 0
    if not 2 < height < 400:
        height = 0
    if len(samples)<max(8,poly.area*0.55) and not height:
        return
    enough = len(samples)>=max(8,poly.area*0.55)
    if enough:
        low,median,high = [float(samples[int(len(samples)*q)]) for q in (.18,.5,.89)]
        # Outlying high returns can be trees or an adjacent tower.
        if not height and high>median*2 and low<median*0.6:
            return
        if not height or (height<50 and abs(height-median)<max(3,height*.35)):
            height = median
    entry = {'ring':coordinates(poly),'height':round(height,1)}
    if tags.get('building:levels','').isdigit():
        entry['levels'] = int(tags['building:levels'])
    if tags.get('building:material') in ('glass','brick','concrete','stone','wood'):
        entry['material'] = tags['building:material']
    if not enough:
        return entry
    entry['lidar'] = True
    # Fit a symmetric roof only when both slopes explain the interior samples.
    if len(entry['ring'])==4 and 1 < high-low < 7 and height<40:
        corners = np.array(poly.exterior.coords)[:4]
        axes = np.roll(corners,-1,axis=0)-corners
        widths = np.linalg.norm(axes,axis=1)
        if min(widths)>3 and abs(axes[0]@axes[1])<.15*widths[0]*widths[1]:
            points = np.column_stack((cols[mask]+x+.5, rows[mask]+y+.5))-corners.mean(axis=0)
            distances = np.abs(points @ axes[:2].T / widths[:2])
            runs = widths[:2]/2-distances
            for kind,rise in [('hipped',runs.min(axis=1)),('gabled',runs[:,np.argmin(widths[:2])])]:
                slope = np.sum((rise-rise.mean())*(values[mask]-median))/max(.01,np.sum((rise-rise.mean())**2))
                peak = slope*min(widths)/2
                intercept = np.median(values[mask]-slope*rise)
                if 1<peak<min(8,height*.7) and np.mean(abs(values[mask]-intercept-slope*rise))<peak*.14:
                    entry.update(height=round(float(intercept+peak),1),roof={'shape':kind,'height':round(float(peak),1)})
                    return entry
    if poly.area<65 or high-low<4:
        return entry
    # Recover podiums and upper floors from contiguous vertical bands.
    ceiling = min(height,high+2) if height>50 else high
    if ceiling-low<4:
        return entry
    cuts = np.linspace(low,ceiling,7)
    sections = []
    for lower,upper in zip(cuts,cuts[1:]):
        active = mask & (values >= (lower+upper)/2)
        if active.sum()<12:
            break
        ratio = active.sum()/poly.area
        sections.append((float(lower),float(upper),float(ratio),active))
    if not sections:
        return entry
    # Rounded high-rises with a continuous setback use concentric cross sections.
    if height>100 and len(entry['ring'])>20 and poly.area/poly.convex_hull.area>.96 and high>height*.85:
        levels = [[0,1]]
        for elevation in np.linspace(height*.12,height*.98,12):
            fraction = np.sum(mask & (values>=elevation))/poly.area
            if fraction>.1:
                levels.append([round(float(elevation),1),round(min(1,float(fraction)**.5),3)])
        if len(levels)>3 and levels[-1][1]<.96:
            entry['profile'] = levels+[[entry['height'],levels[-1][1]]]
            return entry
    # Keep only distinct, substantial steps. Clip contours to the mapped outline.
    tiers = []
    previous = 1
    for lower,upper,ratio,active in sections:
        if ratio>previous-.13 or ratio<.12:
            continue
        contours = []
        for geom,_ in shapes(active.astype('uint8'),mask=active,transform=rasterio.Affine.translation(x,y)):
            clipped = geo.intersection(geo.geometry.shape(geom).simplify(.9),poly)
            for piece in geo.get_parts(clipped):
                if piece.area>=max(8,poly.area*.04) and piece.geom_type=='Polygon' and not piece.interiors:
                    contours.append(coordinates(piece))
        if contours:
            tiers.append([round(lower,1),contours])
            previous = ratio
    if tiers and tiers[-1][0]+1<max(height,high):
        entry.update(tiers=tiers,height=round(max(height,high),1))
    return entry


blocks = defaultdict(list)
for line in open(sys.argv[1]):
    feature = json.loads(line)
    props = feature['properties']
    tags = dict(re.findall(r'"([^"]+)"=>"([^"]*)"',props.get('other_tags') or ''))
    if props['building'] in ('no','construction','roof') or 'building:part' in tags:
        continue
    for i,polygon in enumerate(feature['geometry']['coordinates']):
        if len(polygon)!=1:
            continue
        poly = geo.Polygon([((lon-west)/dx,(north-lat)/dy) for lon,lat in polygon[0]])
        if not poly.is_valid:
            continue
        record = profile(poly,tags)
        if record:
            record['id'] = ('w'+props['osm_way_id'] if props.get('osm_way_id') else 'r'+props['osm_id'])+'-'+str(i)
            center = poly.centroid
            key = f'{floor((west+center.x*dx)*100)}_{floor((north-center.y*dy)*100)}'
            blocks[key].append(record)

output = Path(__file__).resolve().parent.parent/'public'/'neighborhood-data'/'profiles'
output.mkdir(exist_ok=True)
for key,records in blocks.items():
    data = json.dumps(records,separators=(',',':')).encode()
    (output/(key+'.json.gz')).write_bytes(gzip.compress(data,compresslevel=6,mtime=0))
(output/'index.json').write_text(json.dumps(sorted(blocks)))
print(sum(map(len,blocks.values())), 'profiles in',len(blocks),'cells')
