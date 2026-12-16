import matplotlib.pyplot as plt
import numpy as np
import streamlit as st

from geoseis.model import screen, simulate, velocity_model
from geoseis.plotting import sample_extent

DX = 10.0


@st.cache_data
def calculate(frequency, inclusion):
    velocity = velocity_model(anomaly=inclusion)
    time, receivers, gather, _ = simulate(velocity, dx=DX, frequency=frequency)
    baseline = gather
    if inclusion:
        baseline = simulate(velocity_model(anomaly=False), dx=DX, frequency=frequency)[2]
    _, scores = screen(gather, baseline)
    return velocity, time, receivers * DX, gather, scores


st.title('GeoSeis AI — synthetic acoustic lab')
st.caption('Educational synthetic benchmark, not field interpretation.')
frequency = st.slider('Source frequency (Hz)', 8, 20, 15)
inclusion = st.checkbox('Include low-velocity inclusion', True)
velocity, time, receiver_x, gather, scores = calculate(frequency, inclusion)

fig, axes = plt.subplots(1, 2, figsize=(10, 4), layout='constrained')
nz, nx = velocity.shape
extent = sample_extent(np.arange(nx) * DX, np.arange(nz) * DX)
axes[0].imshow(velocity, extent=extent, cmap='viridis')
axes[0].set(title='Known velocity model', xlabel='Distance (m)', ylabel='Depth (m)')
limit = np.percentile(np.abs(gather), 98)
axes[1].imshow(gather, aspect='auto', extent=sample_extent(receiver_x, time),
               cmap='RdBu_r', vmin=-limit, vmax=limit)
axes[1].set(title='Shot gather', xlabel='Receiver x (m)', ylabel='Time (s)')
st.pyplot(fig)
plt.close(fig)

st.line_chart({'Receiver x (m)': receiver_x, 'Receiver anomaly score': scores}, x='Receiver x (m)')
st.caption('Scores rank trace differences from the baseline. They do not locate the inclusion.')
