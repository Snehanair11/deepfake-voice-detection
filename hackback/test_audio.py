import numpy as np
from scipy.io.wavfile import write

# Sample rate
sr = 16000  

# Duration in seconds
duration = 2  

# Generate random audio (dummy)
samples = np.random.randint(-32768, 32767, sr*duration, dtype=np.int16)

# Save as WAV
write("test.wav", sr, samples)

print("Dummy WAV file created: test.wav")
