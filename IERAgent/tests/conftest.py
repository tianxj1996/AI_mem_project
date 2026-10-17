import pathlib
import sys

PROJECT_ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = PROJECT_ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

MOCK_DIR = PROJECT_ROOT / "examples" / "mock"
SCHEMAS_DIR = PROJECT_ROOT / "schemas"
