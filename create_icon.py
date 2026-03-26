import zlib
import struct

# Create a 256x256 white PNG
png_path = r'C:\Users\matte\Documents\cell-culture-tracker\src-tauri\icons\icon.png'

# PNG signature
png_data = b'\x89PNG\r\n\x1a\n'

# IHDR chunk (image header) - 256x256, 8-bit RGB
ihdr_data = struct.pack('>IIBBBBB', 256, 256, 8, 2, 0, 0, 0)
ihdr_crc = zlib.crc32(b'IHDR' + ihdr_data) & 0xffffffff
png_data += struct.pack('>I', 13) + b'IHDR' + ihdr_data + struct.pack('>I', ihdr_crc)

# IDAT chunk - white image data
width, height = 256, 256
raw_data = b''
for y in range(height):
    raw_data += b'\x00'  # filter type
    raw_data += b'\xff\xff\xff' * width  # RGB white pixels

compressed = zlib.compress(raw_data, 9)
idat_crc = zlib.crc32(b'IDAT' + compressed) & 0xffffffff
png_data += struct.pack('>I', len(compressed)) + b'IDAT' + compressed + struct.pack('>I', idat_crc)

# IEND chunk
iend_crc = zlib.crc32(b'IEND') & 0xffffffff
png_data += b'\x00\x00\x00\x00IEND' + struct.pack('>I', iend_crc)

with open(png_path, 'wb') as f:
    f.write(png_data)

print(f'Created 256x256 PNG: {len(png_data)} bytes')

