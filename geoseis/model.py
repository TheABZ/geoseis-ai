import numpy as np
from sklearn.ensemble import IsolationForest


def velocity_model(nz=100, nx=160, anomaly=True):
    """Return a synthetic velocity grid in m/s; z increases downwards."""
    z, x = np.indices((nz, nx))
    v = np.where(z < nz * .55, 1800., 2500.)
    if anomaly:
        v[((z-nz*.38)/(nz*.10))**2 + ((x-nx*.60)/(nx*.09))**2 < 1] = 1350.
    return v


def simulate(v, dx=10., dt=.0015, steps=650, frequency=15., source=None, receivers=None):
    """Second-order 2-D constant-density acoustic finite differences."""
    v = np.asarray(v, dtype=float)
    if v.ndim != 2 or min(v.shape) < 5 or not np.isfinite(v).all() or np.any(v <= 0):
        raise ValueError('velocity must be a positive finite 2-D grid')
    if min(dx, dt, frequency) <= 0 or steps < 1 or v.max()*dt/dx > 1/np.sqrt(2):
        raise ValueError('invalid sampling or unstable CFL number')
    nz, nx = v.shape
    source = (8, nx//2) if source is None else source
    receivers = np.arange(5, nx-5, 3) if receivers is None else np.asarray(receivers, dtype=int)
    if not (1 <= source[0] < nz-1 and 1 <= source[1] < nx-1) or np.any((receivers < 1)|(receivers >= nx-1)):
        raise ValueError('source or receiver outside interior')
    z, x = np.indices(v.shape)
    # Sponge on sides and bottom; top is a pressure-release boundary.
    edge = np.minimum(np.minimum(x, nx-1-x), nz-1-z)
    damp = np.exp(-.12*(np.maximum(0, 15-edge)/15)**2)
    old = np.zeros_like(v); p = old.copy()
    gather = np.zeros((steps, len(receivers)))
    illumination = np.zeros_like(v)
    t = np.arange(steps)*dt
    q = (np.pi*frequency*(t-1.5/frequency))**2
    wavelet = (1-2*q)*np.exp(-q)
    for k in range(steps):
        nxt = np.zeros_like(p)
        lap = p[2:,1:-1]+p[:-2,1:-1]+p[1:-1,2:]+p[1:-1,:-2]-4*p[1:-1,1:-1]
        nxt[1:-1,1:-1] = 2*p[1:-1,1:-1]-old[1:-1,1:-1]+(v[1:-1,1:-1]*dt/dx)**2*lap
        nxt[source] += wavelet[k]
        nxt *= damp
        old, p = p*damp, nxt
        gather[k] = p[source[0], receivers]
        illumination += p*p
    return t, receivers, gather, illumination


def screen(gather, baseline, seed=42):
    """Rank anomalous receiver traces relative to a known reference survey."""
    gather, baseline = np.asarray(gather), np.asarray(baseline)
    if gather.shape != baseline.shape or gather.ndim != 2 or gather.shape[1] < 3:
        raise ValueError('matched 2-D gathers with at least three traces required')
    residual = gather-baseline
    scale = np.sqrt(np.mean(baseline**2, axis=0))+1e-12
    features = np.column_stack([np.sqrt(np.mean(residual**2, axis=0))/scale,
        np.max(np.abs(residual), axis=0)/(np.max(np.abs(baseline), axis=0)+1e-12)])
    model = IsolationForest(random_state=seed, contamination='auto', n_estimators=100)
    model.fit(features)
    return features, -model.score_samples(features)
