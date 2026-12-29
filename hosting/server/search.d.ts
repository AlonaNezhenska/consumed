export function handleApi(req: Request, opts: { env: Record<string, string | undefined>; client?: string; fetch?: typeof fetch }): Promise<Response>;
