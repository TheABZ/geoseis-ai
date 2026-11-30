import streamlit as st
import numpy as np
import matplotlib.pyplot as plt
from geoseis.model import velocity_model, simulate, screen
st.title('GeoSeis AI — synthetic acoustic lab')
st.caption('Educational synthetic benchmark, not field interpretation.')
f=st.slider('Source frequency (Hz)',8,20,15)
a=st.checkbox('Include low-velocity inclusion',True)
@st.cache_data
def calculate(f,a):
    v=velocity_model(anomaly=a); t,r,g,e=simulate(v,frequency=f); b=simulate(velocity_model(anomaly=False),frequency=f)[2]; return v,t,r,g,e,screen(g,b)[1]
v,t,r,g,e,s=calculate(f,a)
fig,ax=plt.subplots(1,2,figsize=(10,4)); ax[0].imshow(v,cmap='viridis'); ax[0].set_title('Known velocity model'); ax[1].imshow(g,aspect='auto',cmap='RdBu_r',vmin=-np.percentile(abs(g),98),vmax=np.percentile(abs(g),98)); ax[1].set_title('Shot gather'); st.pyplot(fig); plt.close(fig)
st.line_chart({'receiver anomaly score':s}); st.caption('Horizontal chart axis is receiver index, not depth.')
