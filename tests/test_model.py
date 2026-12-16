import numpy as np
import pytest
from geoseis.model import velocity_model, simulate, screen
from geoseis.plotting import sample_extent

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


def test_point_source_accepts_list_without_exciting_whole_rows():
    grid = velocity_model(20, 30)
    expected = simulate(grid, steps=1, source=(8, 15))
    actual = simulate(grid, steps=1, source=[8, 15])
    np.testing.assert_array_equal(actual[3], expected[3])
    assert np.count_nonzero(actual[3]) == 1
    assert actual[3][8, 15] > 0


def test_smallest_grid_has_interior_defaults():
    _, receivers, gather, illumination = simulate(velocity_model(5, 5), steps=2)
    np.testing.assert_array_equal(receivers, [1, 2, 3])
    assert gather.shape == (2, 3)
    assert illumination[2, 2] > 0


@pytest.mark.parametrize('kwargs', [
    {'dx': np.inf}, {'dt': np.nan}, {'frequency': np.inf}, {'steps': 1.5}, {'steps': True},
    {'source': [8]}, {'source': (8, 2.5)}, {'source': (0, 2)}, {'receivers': []},
    {'receivers': [2.9]}, {'receivers': [[3, 4]]}, {'receivers': [1, 29]},
])
def test_invalid_sampling_or_geometry(kwargs):
    with pytest.raises(ValueError):
        simulate(velocity_model(20, 30), **kwargs)


def test_screen_uses_signed_floating_point_residuals():
    baseline = np.full((4, 3), 200, dtype=np.uint8)
    features, _ = screen(baseline // 2, baseline)
    np.testing.assert_allclose(features, 0.5)


@pytest.mark.parametrize('gather', [np.empty((0, 3)), np.array([[1, np.nan, 2]])])
def test_screen_rejects_missing_samples(gather):
    with pytest.raises(ValueError):
        screen(gather, gather)


def test_plot_edges_center_receivers_and_time_samples():
    x = np.array([50, 80, 110])
    time = np.arange(3) * 0.0015
    np.testing.assert_allclose(sample_extent(x, time), [35, 125, 0.00375, -0.00075])
