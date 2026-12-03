import math, urllib.request, os, sys
OUT=sys.argv[1]
def tile(lon,lat,z):
    n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; return x,y
z=16
x0,y0=tile(-90.010,40.022,z); x1,y1=tile(-89.968,39.992,z)
tx0,ty0,tx1,ty1=int(x0),int(y0),int(x1),int(y1)
print(tx0,ty0,tx1,ty1,(tx1-tx0+1)*(ty1-ty0+1))
for ty in range(ty0,ty1+1):
  for tx in range(tx0,tx1+1):
    p=f"{OUT}/{z}_{ty}_{tx}.jpg"
    if os.path.exists(p): continue
    u=f"https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{ty}/{tx}"
    req=urllib.request.Request(u,headers={'User-Agent':'map-mockup'})
    open(p,'wb').write(urllib.request.urlopen(req,timeout=30).read())
print('ok')
