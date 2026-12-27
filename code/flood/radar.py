import numpy as np, rasterio, concurrent.futures as cf, time
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine
from extra import *

def one(it):
    for attempt in range(3):
        try:
            with rasterio.Env(**ENV), rasterio.open(signed(it['assets']['vv']['href'])) as s:
                h,w=s.height//64,s.width//64
                a=s.read(1,out_shape=(h,w))
                tr=s.transform*Affine.scale(s.width/w,s.height/h)
                out=np.zeros((HEIGHT,WIDTH),np.float32)
                reproject(np.where(a>0,a,0),out,src_transform=tr,src_crs=s.crs,dst_transform=GRID,dst_crs='EPSG:4326',src_nodata=0,dst_nodata=0,resampling=Resampling.average)
                return out
        except Exception as e:
            time.sleep(3)
    return None

def passes(dt):
    its=search('sentinel-1-rtc',dt); water=np.zeros((HEIGHT,WIDTH),np.uint8); seen=np.zeros_like(water); bad=0
    with cf.ThreadPoolExecutor(10) as ex:
        for a in ex.map(one,its):
            if a is None: bad+=1; continue
            ok=a>0; seen+=ok; water+=ok&(a<0.02)
    print(dt,len(its),'scenes',bad,'failed',flush=True)
    return water,seen

bw,bs=passes('2025-04-20/2025-06-05'); fw,fs=passes('2025-08-20/2025-09-20')
np.savez('s1_2025.npz',base=bw,bseen=bs,flood=fw,fseen=fs)
