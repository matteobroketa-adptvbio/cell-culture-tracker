from PIL import Image
import os

# Open the JPEG and convert to PNG
img = Image.open(r'C:\Users\matte\Documents\cell-culture-tracker\images.jpeg')

# Ensure it's RGB (convert if needed)
if img.mode != 'RGB':
    img = img.convert('RGB')

# Save as PNG in the icons directory
icon_path = r'C:\Users\matte\Documents\cell-culture-tracker\src-tauri\icons\icon.png'
os.makedirs(os.path.dirname(icon_path), exist_ok=True)
img.save(icon_path, 'PNG')

print(f'Converted JPEG to PNG: {os.path.getsize(icon_path)} bytes')
