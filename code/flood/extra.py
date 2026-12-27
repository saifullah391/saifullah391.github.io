import numpy as np, rasterio, requests, concurrent.futures as cf
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from modis import W,S,E,N,RES,WIDTH,HEIGHT,GRID,ENV,STAC,OUT,signed

def search(col, dt):
    body={'collections':[col],'bbox':[W,S,E,N],'datetime':dt,'limit':500}
    return requests.post(STAC,json=body,timeout=120).json()['features']

def warp(href, res, rs, **kw):
    w,h=round((E-W)/res),round((N-S)/res)
    with rasterio.Env(**ENV), rasterio.open(signed(href)) as src:
        with WarpedVRT(src,crs='EPSG:4326',transform=from_origin(W,N,res,res),width=w,height=h,resampling=rs,**kw) as v:
            return v.read(1)

def prepare():
    # population: keep totals when regridding
    with rasterio.open('pop.tif') as src, WarpedVRT(src,crs='EPSG:4326',transform=GRID,width=WIDTH,height=HEIGHT,resampling=Resampling.sum,src_nodata=src.nodata,nodata=0) as v:
        pop=np.nan_to_num(v.read(1)).clip(0)
    np.save('pop.npy',pop); print('population in area',round(pop.sum()/1e6,1),'million',flush=True)

    # land cover 2021: share of each 1 km cell that is cropland (5) or built (7)
    fine=np.zeros((HEIGHT*4,WIDTH*4),np.uint8)
    lc=search('io-lulc-annual-v02','2021-06-01/2021-06-30')
    for it in lc:
        a=warp(it['assets']['data']['href'],RES/4,Resampling.nearest); fine=np.where(a>0,a,fine)
    for code,name in ((5,'crop'),(7,'built')):
        np.save(name+'.npy',(fine==code).reshape(HEIGHT,4,WIDTH,4).mean(axis=(1,3)).astype(np.float32))
    print('land cover tiles',len(lc),flush=True)


if __name__ == '__main__':
    prepare()
