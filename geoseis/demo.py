import argparse
from pathlib import Path
import json
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from .model import velocity_model, simulate, screen


def run(output):
    output = Path(output); output.mkdir(parents=True, exist_ok=True)
    v = velocity_model(); base = velocity_model(anomaly=False)
    t, r, g, energy = simulate(v); _, _, b, _ = simulate(base)
    f, scores = screen(g,b)
    np.savez_compressed(output/'synthetic.npz', velocity=v, baseline_velocity=base, time=t, receivers=r, gather=g, baseline=b, illumination=energy, features=f, scores=scores)
    fig, ax = plt.subplots(2,2,figsize=(12,8),layout='constrained')
    im=ax[0,0].imshow(v,extent=[0,1600,1000,0],cmap='viridis'); fig.colorbar(im,ax=ax[0,0],label='m/s'); ax[0,0].set(title='Synthetic velocity (known truth)',xlabel='Distance (m)',ylabel='Depth (m)')
    lim=np.percentile(np.abs(g),98); ax[0,1].imshow(g,aspect='auto',extent=[r[0]*10,r[-1]*10,t[-1],0],cmap='RdBu_r',vmin=-lim,vmax=lim); ax[0,1].set(title='Synthetic shot gather',xlabel='Receiver x (m)',ylabel='Time (s)')
    ax[1,0].imshow(np.log1p(energy),extent=[0,1600,1000,0],cmap='magma'); ax[1,0].set(title='Log wavefield energy (not an inversion)',xlabel='Distance (m)',ylabel='Depth (m)')
    ax[1,1].plot(r*10,scores,label='Isolation Forest score'); ax[1,1].set(title='Receiver anomaly screening',xlabel='Receiver x (m)',ylabel='Score'); ax[1,1].legend()
    fig.suptitle('GeoSeis AI | synthetic acoustic benchmark',fontsize=16); fig.savefig(output/'benchmark.png',dpi=160); plt.close(fig)
    metrics={'relative_gather_difference':float(np.linalg.norm(g-b)/np.linalg.norm(b)), 'peak_anomaly_receiver_m':int(r[np.argmax(scores)]*10),'cfl':float(v.max()*.0015/10),'receiver_count':len(r),'time_steps':len(t)}
    (output/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n'); print(json.dumps(metrics,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--output',default='examples'); run(p.parse_args().output)
