export type ApiResponse<T> =
    {
        success: true;
        data: T;
        error: null;
    }
    | {
        success: false;
        data: null;
        error: ApiError;
    };

export type ApiError = {
    message: string;
    code: string;
};