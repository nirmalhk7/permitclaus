import { dataSF } from '../data.js'
import { dimensions } from './dimensions.js'

export async function lookup(id, details) {
  const [lot] = await dataSF('acdm-wktn', {
    blklot:id, active:true, $select:'shape,zoning_code,zoning_district,data_as_of'
  })
  if (!lot || !details) return lot?.shape || null
  return {...lot, boundsFeet:dimensions(lot.shape)}
}
