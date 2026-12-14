"""Build a reviewable SF reference index from public directories, never chat text."""
import csv
import hashlib
import datetime
import html.parser
import json
import re
import subprocess
import sys
import urllib.parse as url
import xml.etree.ElementTree as xml
from pathlib import Path

CITY = 'us-ca-sf'
PLANNING = 'https://sfplanning.org/'
SF = 'https://www.sf.gov/'
DATA = 'https://data.sf.gov/resource/'
LAYERS = {
    'zoning': DATA+'3i4a-hu95.json?%24select=distinct%20zoning%2Ccodesectio%2Curl%2Cdistrictna&%24limit=500',
    'special': DATA+'rxfc-8aap.json?%24select=name%2Curl&%24limit=5000'
}
PAGES = {
    'works': 'https://sfpublicworks.org/services/permits',
    'fire': 'https://sf-fire.org/our-organization/division-fire-prevention-investigation/administrative-bulletins/2025',
    'plancheck': 'https://sf-fire.org/services/plan-check',
    'zoning': PLANNING+'zoning',
    'permits': PLANNING+'permits',
    'interpretations': PLANNING+'permit/zoning-administrator-interpretations-planning-code',
    'codes': SF+'resource--2025--current-san-francisco-building-codes',
    'sheets': SF+'resource--2022--information-sheets-dbi',
    'building': SF+'topics--building-permits',
}
HOSTS = {'www.sf.gov','sf.gov','media.api.sf.gov','sfplanning.org','files.sfplanning.org',
         'codelibrary.amlegal.com','www.dgs.ca.gov','feecalculator.sfplanning.org','sfplanninggis.org'}

def row(kind,title,link,origin,zone=''):
    return dict(city=CITY,kind=kind,title=' '.join(title.split())[:250],url=link,
                origin=origin,observed=datetime.datetime.now(datetime.UTC).date(),zone=zone)

def districts(data,kind):
    for item in data:
        link=item.get('url','').strip()
        if not link.startswith('https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/'):
            continue
        zone=item.get('zoning','')
        title=item.get('name') or zone+' '+item.get('districtna','')
        section=item.get('codesectio','')
        if re.fullmatch(r'\d+(?:\.\d+)*[a-zA-Z]?',section):
            title+=' §'+section
        yield row(kind,title,link,LAYERS[kind],zone)

class Anchors(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
        self.href=None

    def handle_starttag(self,tag,attrs):
        if tag=='a':
            self.href=dict(attrs).get('href')
            self.label=[]

    def handle_data(self,data):
        if self.href:
            self.label.append(data)

    def handle_endtag(self,tag):
        if tag=='a' and self.href:
            self.links.append((self.href,''.join(self.label).strip()))
            self.href=None

def documents(origin,page):
    anchors=Anchors()
    # DBI labels the link with a sheet number, then gives its subject after a break.
    page=re.sub(r'(<a [^>]*>[A-Z]-[0-9]+[A-Z]?)</a><br[^>]*>([^<]+)',r'\1 — \2</a>',page)
    if origin==PAGES['fire']:
        page=re.sub(r'(\d+\.\d+)(?:\s|&nbsp;)*([A-Z]?)(<a [^>]*>)',r'\3\1 \2',page)
    anchors.feed(page)
    for href,title in anchors.links:
        link=url.urljoin(origin,href)
        parts=url.urlsplit(link)
        if not title or parts.scheme!='https' or parts.query and origin in (PAGES['works'],PAGES['fire'],PAGES['plancheck']):
            continue
        if origin==PAGES['works']:
            if parts.netloc=='sfpublicworks.org' and (parts.path=='/buildingpermits' or
                    re.fullmatch('/services/permits/[a-z-]+',parts.path)) and parts.path.split('/')[-1] not in {
                    'apply-online-registered-user','online-payment','permit-search','mobile-food-facilities',
                    'free-sample-merchandise','street-vendor','display-merchandise'}:
                yield row('index','SF Public Works — '+title,link,origin)
            continue
        if origin==PAGES['fire']:
            if parts.netloc=='sf-fire.org' and re.fullmatch(r'/media/[0-9]+',parts.path):
                yield row('guidance','SFFD 2025 bulletin '+title,link,origin)
            continue
        if origin==PAGES['plancheck']:
            if link in (SF+'get-a-fire-alarm-permit',SF+'get-a-fire-sprinkler-permit','https://sf-fire.org/services/permits'):
                yield row('index','SFFD — '+title,link,origin)
            continue
        if parts.netloc not in HOSTS:
            continue
        if parts.netloc=='codelibrary.amlegal.com' and parts.path.startswith('/codes/san_francisco/'):
            yield row('code',title,link,origin)
        elif parts.path.lower().endswith('.pdf'):
            yield row('guidance',title,link,origin)
        elif parts.netloc in {'www.dgs.ca.gov','feecalculator.sfplanning.org','sfplanninggis.org'}:
            if parts.netloc=='sfplanninggis.org':
                title='SF Property Information Map'
                link=link.rstrip('/')
            if parts.netloc=='www.dgs.ca.gov':
                title='California Building Standards Code'
            yield row('directory',title,link,origin)

# Project-specific official pages with ambiguous slugs. Include only while the
# exact URL is listed in a municipal sitemap, avoiding notices and unrelated permits.
GUIDES = frozenset(Path(__file__).with_name('sf-guides.txt').read_text().splitlines())

def relevant(link):
    if link in GUIDES:
        return True
    path=url.urlsplit(link).path.removeprefix('/index.php').lower()
    if re.search(r'/(event|news|meeting|reports|press-release|location|departments|staff|calendar)(-|/)',path):
        return False
    if re.search('film-permit|food-permit|thank-you-|customer-forum|vacancy-notice|cannabis|entertainment-permit',path):
        return False
    if path.startswith('/permit/'):
        return True
    if link.startswith(PLANNING) and path.startswith('/resource/'):
        return bool(re.search('zoning|building|development|dwelling|housing|bulletin|code|permit|setback|residential|preservation|fee-|design-guidelines|environmental-review|conditional-use|variance|rear-yard|floor-area|accessory|adu-|demolition|height|alteration|subdivision|remodel|planning-application',path))
    return bool(re.search(r'building-permit|zoning|building-code|building-inspection|accessory-dwelling|adu-|soft-story|electrical-permit|plumbing-permit|mechanical-permit|demolition-permit|fire-permit|construction-permit|fire-safety|housing-code|green-building|seismic-retrofit|inclusionary-housing|permit-review|permit-application|construction-inspection|permit-exemption|planning-code|plan-check|permit-issuance|permit-to-build|certificate-occupancy|residential-construction|dbi-|sidewalk-permit|street-space-permit',path))

def follow(link):
    return link.startswith(PLANNING) and bool(re.search(
        r'/(resource/(planning-director-bulletin|zoning-administrator-bulletin|fee-schedule|preservation-bulletins|zoning-height|zoning-use)|permit/(homeowners|developers|small-businesses))',link))

def publisher():
    # A dated publisher index. When a section has no permalink, link to its parent.
    data=json.loads(Path(__file__).with_name('sf-publisher.json').read_text())
    for title,link in data['links']:
        yield dict(row('article',title,link,data['origin']),observed=data['observed'])
    for section,parent,keywords,target in data['sections']:
        origin=data['links'][parent][1]
        title=f'SF Planning §{section} {keywords}'
        yield dict(row('section',title,target or origin,origin),observed=data['observed'])

    # These are cross-references only. Resolve the current text before citing.
    archive=json.loads(Path(__file__).with_name('sf-archive.json').read_text())
    for article in archive['articles']:
        for section,keywords,link in article['entries']:
            title=f"SF Planning §{section} {keywords} (archive {archive['edition']}, verify current version)"
            target=link or data['links'][article['parent']][1]
            yield dict(row('archive',title,target,article['source']),observed=archive['observed'])

def collect(folder):
    yield from publisher()
    def read(name,link):
        cache=folder/name
        if not cache.exists():
            content=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','45',link])
            cache.write_bytes(content)
        return cache.read_text()

    for kind,link in LAYERS.items():
        data=json.loads(read(kind+'.json',link))
        if not data or len(data)>=int(url.parse_qs(url.urlsplit(link).query)['$limit'][0]):
            raise ValueError('Empty or truncated layer: '+kind)
        yield from districts(data,kind)
    for key,link in PAGES.items():
        page=read(key+'.html',link)
        title=re.search('<title[^>]*>(.*?)</title>',page,re.S)
        if not title or 'Just a moment' in title[1]:
            raise ValueError(link)
        yield row('directory',title[1],link,link)
        yield from documents(link,page)
    for key,title in [('acdm-wktn','Active and retired parcels'),('i98e-djp9','Building permits'),
                      ('3i4a-hu95','Zoning districts'),('h9wh-cg3m','Height and bulk'),('rxfc-8aap','Special use districts')]:
        yield row('dataset',title,'https://data.sf.gov/d/'+key,'https://data.sf.gov/api/views/'+key)
    index=xml.fromstring(read('sfplanning.org.xml',PLANNING+'sitemap.xml'))
    maps=[('www.sf.gov.xml',SF+'sitemap.xml')]
    for n,node in enumerate(index.findall('.//{*}loc'),1):
        if not node.text.startswith(PLANNING+'sitemap.xml?page='):
            raise ValueError('Unexpected sitemap')
        maps.append((f'planning{n}.xml',node.text))
    for name,link in maps:
        tree=xml.fromstring(read(name,link))
        for node in tree.findall('.//{*}loc'):
            target=node.text
            if target.startswith((PLANNING,SF)) and relevant(target):
                title=url.urlsplit(target).path.rstrip('/').split('/')[-1].replace('-',' ')
                yield row('index',title,target,link)
                if follow(target):
                    name_key=hashlib.sha256(target.encode()).hexdigest()+'.html'
                    page=read(name_key,target)
                    yield from documents(target,page)

if __name__=='__main__':
    folder=Path(sys.argv[1])
    folder.mkdir(exist_ok=True)
    rows={(r['kind'],r['zone'],r['url'],r['title']):r for r in collect(folder)}
    writer=csv.DictWriter(sys.stdout,fieldnames=['city','kind','title','url','origin','observed','zone'])
    writer.writeheader()
    for key in sorted(rows):
        writer.writerow(rows[key])
