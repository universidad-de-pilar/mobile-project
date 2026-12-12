import { ApiError } from '@/lib/api';

export type EmployeeRole = 'employee' | 'owner';
export type EmployeeForm = { email: string; firstName: string; lastName: string; password: string; storeIds: string[]; role: EmployeeRole };
export type NewEmployeeInput = { email: string; first_name: string; last_name: string; password: string; store_ids: string[]; role: EmployeeRole };
type Field = keyof EmployeeForm;

// Mismas reglas que el registro del backend (create-user.dto.ts).
const PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

export const nameError = (name: string) =>
  name.trim().length < 3 ? 'Ingresá al menos 3 caracteres.' : undefined;

export const passwordError = (password: string) =>
  PASSWORD.test(password) ? undefined : 'Mínimo 8 caracteres con mayúscula, minúscula, número y carácter especial.';

export const storesError = (ids: string[]) => (ids.length ? undefined : 'Elegí al menos un local.');

export function validateEmployee(form: EmployeeForm): { input?: NewEmployeeInput; errors?: Partial<Record<Field, string>> } {
  const v = { ...form, email: form.email.trim(), firstName: form.firstName.trim(), lastName: form.lastName.trim() };
  // Un admin ve todos los locales: no se le asignan.
  const isOwner = v.role === 'owner';
  const errors: Partial<Record<Field, string>> = {
    email: /^\S+@\S+\.\S+$/.test(v.email) ? undefined : 'Ingresá un email válido.',
    firstName: nameError(v.firstName),
    lastName: nameError(v.lastName),
    password: passwordError(v.password),
    storeIds: isOwner ? undefined : storesError(v.storeIds),
  };
  const found = Object.fromEntries(Object.entries(errors).filter(([, m]) => m));
  if (Object.keys(found).length) return { errors: found };
  return {
    input: {
      email: v.email,
      first_name: v.firstName,
      last_name: v.lastName,
      password: v.password,
      store_ids: isOwner ? [] : v.storeIds,
      role: v.role,
    },
  };
}

/**
 * Cambios sin guardar en la edición de un empleado: nombre y apellido (sin espacios de
 * más) y los locales como conjunto (el orden de la selección no importa).
 */
export function employeeDraftDirty(
  form: Pick<EmployeeForm, 'firstName' | 'lastName' | 'storeIds'>,
  employee: { first_name: string; last_name: string; store_ids: string[] },
): boolean {
  if (form.firstName.trim() !== employee.first_name.trim()) return true;
  if (form.lastName.trim() !== employee.last_name.trim()) return true;
  const saved = new Set(employee.store_ids);
  const current = new Set(form.storeIds);
  return current.size !== saved.size || [...current].some((id) => !saved.has(id));
}

// En el equipo del comercio el owner se muestra como "Admin".
export const memberRoleLabel = (role: string) => (role === 'owner' ? 'Admin' : 'Empleado');

/** Nadie cambia su propio rol (el backend también lo rechaza). */
export const canChangeRole = (member: { user_id: string }, currentUserId: string | undefined, canUpdate: boolean) =>
  canUpdate && member.user_id !== currentUserId;

export const toggleStore = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];

export function storesSummary(ids: string[], stores: { store_id: string; name: string }[]) {
  const names = stores.filter((s) => ids.includes(s.store_id)).map((s) => s.name);
  return names.length ? names.join(', ') : 'Sin locales';
}

export function employeeErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'EMAIL_TAKEN') return 'Ese email ya está registrado.';
    if (error.code === 'INVALID_STORES') return 'Algún local no pertenece a tu comercio.';
    if (error.code === 'CANNOT_DEACTIVATE_SELF') return 'No podés desactivarte a vos mismo.';
    if (error.code === 'CANNOT_CHANGE_OWN_ROLE') return 'No podés cambiar tu propio rol.';
    if (error.code === 'LAST_OWNER') return 'El comercio tiene que tener al menos un admin.';
    if (error.code === 'EMPLOYEE_NOT_EDITABLE') return 'Este usuario no se puede editar.';
    if (error.code === 'EMPLOYEE_NOT_FOUND') return 'El empleado ya no existe.';
    if (error.status === 403) return 'No tenés permiso para hacer esto.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo completar la operación.';
}
