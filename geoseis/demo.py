import argparse
import json
from pathlib import Path

import matplotlib
import numpy as np

matplotlib.use('Agg')
import matplotlib.pyplot as plt

from .model import screen, simulate, velocity_model
from .plotting import sample_extent


def run(output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    dx, dt = 10., .0015
    v = velocity_model()
    base = velocity_model(anomaly=False)
    t, r, g, energy = simulate(v, dx=dx, dt=dt)
    _, _, b, _ = simulate(base, dx=dx, dt=dt)
    features, scores = screen(g, b)
    np.savez_compressed(output/'synthetic.npz', velocity=v, baseline_velocity=base, time=t,
                        receivers=r, gather=g, baseline=b, illumination=energy,
                        features=features, scores=scores)

    nz, nx = v.shape
    grid = sample_extent(np.arange(nx) * dx, np.arange(nz) * dx)
    receiver_x = r * dx
    fig, ax = plt.subplots(2, 2, figsize=(12, 8), layout='constrained')
    im = ax[0, 0].imshow(v, extent=grid, cmap='viridis')
    fig.colorbar(im, ax=ax[0, 0], label='m/s')
    ax[0, 0].set(title='Synthetic velocity (known truth)', xlabel='Distance (m)', ylabel='Depth (m)')

    limit = np.percentile(np.abs(g), 98)
    ax[0, 1].imshow(g, aspect='auto', extent=sample_extent(receiver_x, t),
                    cmap='RdBu_r', vmin=-limit, vmax=limit)
    ax[0, 1].set(title='Synthetic shot gather', xlabel='Receiver x (m)', ylabel='Time (s)')

    ax[1, 0].imshow(np.log1p(energy), extent=grid, cmap='magma')
    ax[1, 0].set(title='Log wavefield energy (not an inversion)', xlabel='Distance (m)', ylabel='Depth (m)')
    ax[1, 1].plot(receiver_x, scores, label='Isolation Forest score')
    ax[1, 1].set(title='Receiver anomaly screening', xlabel='Receiver x (m)', ylabel='Score')
    ax[1, 1].legend()
    fig.suptitle('GeoSeis AI | synthetic acoustic benchmark', fontsize=16)
    fig.savefig(output/'benchmark.png', dpi=160)
    plt.close(fig)

    metrics = {
        'relative_gather_difference': float(np.linalg.norm(g-b) / np.linalg.norm(b)),
        'peak_anomaly_receiver_m': int(receiver_x[np.argmax(scores)]),
        'cfl': float(v.max() * dt / dx),
        'receiver_count': len(r),
        'time_steps': len(t),
    }
    summary = json.dumps(metrics, indent=2)
    (output/'metrics.json').write_text(summary + '\n')
    print(summary)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='examples')
    run(parser.parse_args().output)
