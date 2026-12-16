from numbers import Integral, Real

import numpy as np
from sklearn.ensemble import IsolationForest


def velocity_model(nz=100, nx=160, anomaly=True):
    """Return a synthetic velocity grid in m/s; z increases downwards."""
    z, x = np.indices((nz, nx))
    v = np.where(z < nz * .55, 1800., 2500.)
    if anomaly:
        v[((z-nz*.38)/(nz*.10))**2 + ((x-nx*.60)/(nx*.09))**2 < 1] = 1350.
    return v


def _interior_indices(values, size):
    indices = np.asarray(values)
    if (indices.ndim != 1 or indices.size == 0 or indices.dtype.kind not in 'iuf'
            or not np.isfinite(indices).all() or np.any(indices != np.floor(indices))
            or np.any(indices < 1) or np.any(indices >= np.asarray(size) - 1)):
        raise ValueError('use a nonempty vector of integer grid indices inside the boundary')
    return indices.astype(np.intp)


def simulate(v, dx=10., dt=.0015, steps=650, frequency=15., source=None, receivers=None):
    """Run the 2-D acoustic solver with a (z, x) point source and receiver x indices at source depth."""
    v = np.asarray(v, dtype=float)
    if v.ndim != 2 or min(v.shape) < 5 or not np.isfinite(v).all() or np.any(v <= 0):
        raise ValueError('velocity must be a positive finite 2-D grid')
    if not isinstance(steps, Integral) or isinstance(steps, bool) or steps < 1:
        raise ValueError('steps must be a positive integer')
    if any(not isinstance(value, Real) or isinstance(value, bool)
           or not np.isfinite(value) or value <= 0 for value in (dx, dt, frequency)):
        raise ValueError('dx, dt and frequency must be positive and finite')
    if v.max()*dt/dx > 1/np.sqrt(2):
        raise ValueError('invalid sampling or unstable CFL number')
    nz, nx = v.shape
    if source is None:
        source = (8 if nz >= 10 else nz//2, nx//2)
    if np.shape(source) != (2,):
        raise ValueError('source must be a (z, x) pair')
    # A list in nxt[source] would select whole rows instead of a single cell.
    source = tuple(_interior_indices(source, v.shape))
    if receivers is None:
        receivers = np.arange(5, nx-5, 3) if nx > 10 else np.arange(1, nx-1)
    receivers = _interior_indices(receivers, nx)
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
    # Subtraction and squaring can wrap in the input integer dtype.
    gather, baseline = np.asarray(gather, dtype=float), np.asarray(baseline, dtype=float)
    if (gather.shape != baseline.shape or gather.ndim != 2 or gather.shape[0] == 0
            or gather.shape[1] < 3 or not np.isfinite(gather).all() or not np.isfinite(baseline).all()):
        raise ValueError('matched finite 2-D gathers with samples and at least three traces required')
    residual = gather-baseline
    scale = np.sqrt(np.mean(baseline**2, axis=0))+1e-12
    features = np.column_stack([np.sqrt(np.mean(residual**2, axis=0))/scale,
        np.max(np.abs(residual), axis=0)/(np.max(np.abs(baseline), axis=0)+1e-12)])
    model = IsolationForest(random_state=seed, contamination='auto', n_estimators=100)
    model.fit(features)
    return features, -model.score_samples(features)
