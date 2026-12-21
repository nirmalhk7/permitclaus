import { dataSF } from '../data.js'
import { dimensions } from './dimensions.js'

export async function lookup(id, details, signal) {
  const [lot] = await dataSF('acdm-wktn', {
    blklot:id, active:true, $select:'shape,zoning_code,zoning_district,data_as_of'+
      (details?',blklot,block_num,lot_num':'')+
      (details==='workshop'?',centroid_latitude,centroid_longitude':'')
  }, signal)
  if (!lot || !details) return lot?.shape || null
  return {...lot, boundsFeet:dimensions(lot.shape)}
}
