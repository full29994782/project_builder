"""Run the folder dialog in the desktop session of the local API."""

import sys
from pathlib import Path
from tkinter import Tk, filedialog

if __name__ == "__main__":
    root = Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    try:
        path = filedialog.askdirectory(title="프로젝트 생성 위치 선택", mustexist=True, parent=root)
        if path:
            sys.stdout.write(str(Path(path)))
    finally:
        root.destroy()
