class HarnessError(Exception):
    def __init__(self, code: str, message: str, status: int = 422, details=None):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status
        self.details = details or {}


class ToolError(Exception):
    def __init__(self, code: str, message: str, *, retryable: bool = False,
                 category: str = "INPUT", details=None):
        super().__init__(message)
        self.code, self.message = code, message
        self.retryable, self.category = retryable, category
        self.details = details or {}

    def as_dict(self):
        return dict(code=self.code, message=self.message, retryable=self.retryable,
                    category=self.category, details=self.details)

