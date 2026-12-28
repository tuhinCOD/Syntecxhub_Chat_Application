import axios from "axios";

type ApiResponse<T> = { message: string; data?: T };
export type FieldErrors = Record<string, string[]>;

export type ApiError = Error & { errors?: FieldErrors; data?: unknown };

type ErrorPayload = {
	message?: string;
	errors?: { fieldErrors?: FieldErrors } | FieldErrors;
	data?: unknown;
};

function toApiError(error: unknown): ApiError {
	if (axios.isAxiosError(error)) {
		const payload = (error.response?.data ?? {}) as ErrorPayload;
		const err = new Error(
			String(payload.message || error.message || "Request failed"),
		) as ApiError;
		const errors = payload.errors;
		if (errors && typeof errors === "object" && !Array.isArray(errors)) {
			err.errors =
				"fieldErrors" in errors
					? (errors.fieldErrors as FieldErrors | undefined)
					: (errors as FieldErrors);
		}
		err.data = payload.data;
		return err;
	}
	return new Error("Request failed") as ApiError;
}

async function request<T>(
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	payload?: unknown,
	params?: Record<string, unknown>,
): Promise<ApiResponse<T>> {
	try {
		const response = await axios.request<ApiResponse<T>>({
			method,
			url: `/api${path}`,
			data: payload,
			params,
			withCredentials: true,
		});
		return response.data;
	} catch (error: unknown) {
		throw toApiError(error);
	}
}

async function requestForm<T>(
	method: "POST" | "PUT",
	path: string,
	payload: FormData,
): Promise<ApiResponse<T>> {
	try {
		const response = await axios.request<ApiResponse<T>>({
			method,
			url: `/api${path}`,
			data: payload,
			headers: { "Content-Type": "multipart/form-data" },
			withCredentials: true,
		});
		return response.data;
	} catch (error: unknown) {
		throw toApiError(error);
	}
}

export const api = {
	get: <T>(path: string, params?: Record<string, unknown>) =>
		request<T>("GET", path, undefined, params),
	post: <T>(path: string, payload?: unknown) =>
		request<T>("POST", path, payload),
	put: <T>(path: string, payload?: unknown) => request<T>("PUT", path, payload),
	delete: <T>(path: string) => request<T>("DELETE", path),
	postForm: <T>(path: string, payload: FormData) =>
		requestForm<T>("POST", path, payload),
	putForm: <T>(path: string, payload: FormData) =>
		requestForm<T>("PUT", path, payload),
};

export function getApiErrorMessage(error: unknown) {
	if (error instanceof Error) return error.message;
	return "Request failed";
}
