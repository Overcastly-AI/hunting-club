import math, json, sys
from PIL import Image
D=sys.argv[1]; OUT=sys.argv[2]
z=16; tx0,ty0,tx1,ty1=16382,24805,16389,24812
W=(tx1-tx0+1)*256; H=(ty1-ty0+1)*256
im=Image.new('RGB',(W,H))
for ty in range(ty0,ty1+1):
  for tx in range(tx0,tx1+1):
    im.paste(Image.open(f"{D}/{z}_{ty}_{tx}.jpg").convert('RGB'),((tx-tx0)*256,(ty-ty0)*256))
im.save(OUT+'.jpg',quality=82)
def px(lon,lat):
  n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
  return round((x-tx0)*256,1), round((y-ty0)*256,1)
b=[[-90,40],[-89.981,40],[-89.981,40.007],[-89.986,40.007],[-89.986,40.0145],[-90,40.0145]]
north=[[-89.9995,40.0085],[-89.9905,40.0085],[-89.9905,40.014],[-89.9995,40.014]]
creek=[[-89.998,40.0015],[-89.989,40.0015],[-89.986,40.005],[-89.995,40.0065],[-89.998,40.0045]]
st={'Creek Stand':(-89.994,40.0035),'Big Oak Ladder':(-89.9965,40.0118),'Field Blind':(-89.9925,40.0098)}
print(W,H)
print(json.dumps({'boundary':[px(*p) for p in b],'north':[px(*p) for p in north],'creek':[px(*p) for p in creek],'stands':{k:px(*v) for k,v in st.items()}}))
