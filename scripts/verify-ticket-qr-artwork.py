import json
from pathlib import Path
import cv2
root=Path('ticket-qr-evidence')
for i,expected in enumerate(json.loads((root/'expected.json').read_text())):
    for mode in ['plain','art']:
        img=cv2.imread(str(root/f'{i}-{mode}.png'))
        assert img is not None
        decoded,points,_=cv2.QRCodeDetector().detectAndDecode(img)
        assert decoded==expected, f'Synthetic QR decoding failed: {i}-{mode}'
        print(f'QR decode passed: {i}-{mode}')
