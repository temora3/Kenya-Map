import osmtogeojson from 'osmtogeojson'

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'

function boundsToOverpassBbox(bounds) {
  const south = bounds.getSouth()
  const west = bounds.getWest()
  const north = bounds.getNorth()
  const east = bounds.getEast()
  return `${south},${west},${north},${east}`
}

export async function fetchOsmFiberData(bounds) {
  const bbox = boundsToOverpassBbox(bounds)
  const query = `
    [out:json][timeout:25];
    (
      way["cable"="fibre_optic"](${bbox});
      way["cable"="fiber_optic"](${bbox});
      way["telecom"](${bbox});
      way["communication"](${bbox});
      node["telecom"](${bbox});
      node["communication"](${bbox});
      node["man_made"="communications_tower"](${bbox});
    );
    out body;
    >;
    out skel qt;
  `
  const response = await fetch(OVERPASS_URL, {
    method: 'POST',
    body: query,
  })
  if (!response.ok) {
    throw new Error('Failed to fetch OSM fiber data')
  }
  const osmJson = await response.json()
  return osmtogeojson(osmJson)
}
