import numpy as np
import pytest
from geoseis.model import velocity_model, simulate, screen

def test_cfl():
    with pytest.raises(ValueError): simulate(velocity_model(),dt=.01)

def test_repeatable():
    v=velocity_model(40,60)
    a=simulate(v,steps=120)[2]; b=simulate(v,steps=120)[2]
    assert np.isfinite(a).all() and np.max(np.abs(a))>0
    np.testing.assert_array_equal(a,b)

def test_anomaly_changes_wavefield():
    a=simulate(velocity_model(),steps=500)[2]; b=simulate(velocity_model(anomaly=False),steps=500)[2]
    assert np.linalg.norm(a-b)>0.01
    f,s=screen(a,b); assert f.shape==(a.shape[1],2) and np.isfinite(s).all()
    np.testing.assert_array_equal(screen(a,b)[1],s)

def test_symmetry():
    v=np.full((60,81),1800.)
    g=simulate(v,steps=220,source=(8,40),receivers=[20,60])[2]
    np.testing.assert_allclose(g[:,0],g[:,1],atol=1e-10)

def test_zero_residual():
    g=np.ones((20,10)); f,s=screen(g,g)
    assert np.all(f==0) and np.ptp(s)==0
