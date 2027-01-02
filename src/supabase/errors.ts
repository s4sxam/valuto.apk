export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleDatabaseError(error: unknown, operation: OperationType, path: string): never {
  console.error('Valuto DB error:', operation, path, error);
  if (error instanceof Error) throw error;
  throw new Error('Valuto could not complete the database operation.');
}
