"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, Table, Td, Th, useConfirm } from "@/components/ui";
import { PhoneInput } from "@/components/PhoneInput";
import { TemporaryPasswordModal, type TemporaryPassword } from "@/components/PasswordReset";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { JOB_TITLE_LABEL, JOB_TITLE_PERMISSIONS, PERMISSION_LABEL, formatMoney } from "@/lib/format";
import type { Employee, JobTitle, Permission } from "@/lib/types";

const ALL_PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];
const EMPLOYEE_PERMISSIONS = ALL_PERMISSIONS;

/** Job picker: choosing one fills in its usual permissions. */
function JobPicker({ value, onPick }: { value: JobTitle | null; onPick: (j: JobTitle) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-slate-700">Vəzifə</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(JOB_TITLE_LABEL) as JobTitle[]).map((j) => (
          <button key={j} type="button" onClick={() => onPick(j)}
            className={`rounded-full border px-3 py-1.5 text-sm ${value === j ? "border-gold-500 bg-gold-500/10 font-semibold text-navy-800" : "border-slate-300 text-slate-600 hover:border-slate-400"}`}>
            {JOB_TITLE_LABEL[j]}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">Vəzifə seçəndə uyğun icazələr özü işarələnir. İşçi daxil olanda yalnız işarələnmiş bölmələri görür.</p>
    </fieldset>
  );
}

type Pay = { type: "" | "MONTHLY" | "HOURLY"; rate: string };

/** Maaş: monthly salary or hourly rate; empty = set later on the "İşçi maaşı" page. */
function PayFields({ value, onChange, error }: { value: Pay; onChange: (p: Pay) => void; error?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Maaş növü">
        <select className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={value.type}
          onChange={(e) => onChange({ ...value, type: e.target.value as Pay["type"] })}>
          <option value="">Sonra təyin ediləcək</option>
          <option value="MONTHLY">Aylıq maaş</option>
          <option value="HOURLY">Saatlıq</option>
        </select>
      </Field>
      {value.type && (
        <Field label={value.type === "MONTHLY" ? "Aylıq maaş (₼)" : "Saatlıq ödəniş (₼)"} error={error}>
          <Input required inputMode="decimal" value={value.rate} placeholder={value.type === "MONTHLY" ? "700" : "5"}
            onChange={(e) => onChange({ ...value, rate: e.target.value })} />
        </Field>
      )}
    </div>
  );
}

const payJson = (p: Pay) => p.type ? { payType: p.type, payRate: p.rate.replace(",", ".") } : { payType: null, payRate: null };

function PermissionChecks({ value, onChange, options }: { value: Permission[]; onChange: (v: Permission[]) => void; options: Permission[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-slate-700">İcazələr</legend>
      {options.map((p) => {
        const checked = value.includes(p);
        return (
          <label key={p} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${checked ? "border-gold-500 bg-gold-500/5" : "border-slate-200 hover:border-slate-300"}`}>
            <input
              type="checkbox"
              className="h-4 w-4 accent-navy-800"
              checked={checked}
              onChange={() => onChange(checked ? value.filter((x) => x !== p) : [...value, p])}
            />
            <span className="text-navy-800">{PERMISSION_LABEL[p]}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

export default function EmployeesPage() {
  const { isOwner } = useAuth();
  const [items, setItems] = useState<Employee[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [reload, setReload] = useState(0);
  const [temp, setTemp] = useState<TemporaryPassword | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  async function resetPassword(e: Employee) {
    const ok = await confirm(
      <>
        <strong>{e.fullName}</strong> üçün yeni müvəqqəti şifrə yaradılsın? İşçi daxil olanda özünə yeni şifrə təyin edəcək.
      </>,
      { title: "İşçinin şifrəsini sıfırla", confirmLabel: "Bəli, sıfırla" },
    );
    if (!ok) return;
    try {
      setTemp(await api<TemporaryPassword>(`/api/employees/${e.memberId}/reset-password`, { method: "POST" }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Şifrə sıfırlanmadı");
    }
  }

  useEffect(() => {
    if (!isOwner) return;
    api<Employee[]>("/api/employees")
      .then(setItems)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Siyahı yüklənmədi"));
  }, [isOwner, reload]);

  async function toggleActive(e: Employee) {
    try {
      await api(`/api/employees/${e.memberId}`, { method: "PUT", json: { permissions: e.permissions, active: !e.active, jobTitle: e.jobTitle ?? null } });
      setNotice(e.active ? "İşçi deaktiv edildi" : "İşçi aktivləşdirildi");
      setReload((r) => r + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Dəyişiklik saxlanılmadı");
    }
  }

  if (!isOwner) return <Card><EmptyState title="Yalnız mağaza sahibi işçiləri idarə edə bilər" /></Card>;

  return (
    <>
      <PageHeader
        title="İşçilər"
        subtitle="Hər işçiyə yalnız lazım olan bölmələr üzrə icazə verin"
        actions={<Button variant="gold" onClick={() => setCreating(true)}>+ İşçi əlavə et</Button>}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {notice && <div className="mb-4"><Alert kind="success">{notice}</Alert></div>}

      <Card>
        {!items ? (
          <Spinner />
        ) : items.length === 0 ? (
          <EmptyState title="İşçi yoxdur" text="Kassir və ya mühasib hesabı yaradın." />
        ) : (
          <Table>
            <thead className="bg-slate-50/70">
              <tr><Th>Ad</Th><Th>E-poçt</Th><Th>İcazələr</Th><Th>Status</Th><Th className="text-right">Əməliyyat</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((e) => (
                <tr key={e.memberId} className="transition-colors hover:bg-gold-500/5">
                  <Td className="font-medium text-navy-800">{e.fullName}<div className="text-xs font-normal text-slate-500">{e.jobTitle ? JOB_TITLE_LABEL[e.jobTitle] : "Vəzifə seçilməyib"}{e.payType && e.payRate != null ? ` · ${formatMoney(e.payRate)}${e.payType === "HOURLY" ? "/saat" : "/ay"}` : ""}</div></Td>
                  <Td className="text-slate-500">{e.email}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {e.permissions.length === 0 && <span className="text-xs text-slate-400">İcazə yoxdur</span>}
                      {e.permissions.map((p) => <Badge key={p} tone="navy">{PERMISSION_LABEL[p]}</Badge>)}
                    </div>
                  </Td>
                  <Td><Badge tone={e.active ? "emerald" : "rose"}>{e.active ? "Aktiv" : "Deaktiv"}</Badge></Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" onClick={() => setEditing(e)}>İcazələr</Button>
                      <Button variant="ghost" onClick={() => resetPassword(e)}>Şifrəni sıfırla</Button>
                      <Button variant="outline" onClick={() => toggleActive(e)}>{e.active ? "Deaktiv et" : "Aktiv et"}</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {confirmDialog}
      {temp && <TemporaryPasswordModal result={temp} onClose={() => setTemp(null)} />}
      {creating && (
        <CreateEmployeeModal
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setNotice("İşçi hesabı yaradıldı");
            setReload((r) => r + 1);
          }}
        />
      )}
      {editing && (
        <EditPermissionsModal
          employee={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setNotice("İcazələr yeniləndi");
            setReload((r) => r + 1);
          }}
        />
      )}
    </>
  );
}

function CreateEmployeeModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ fullName: "", email: "", password: "", phone: "" });
  const [pay, setPay] = useState<Pay>({ type: "", rate: "" });
  const [perms, setPerms] = useState<Permission[]>(["CUSTOMER_DEBTS"]);
  const [job, setJob] = useState<JobTitle | null>(null);
  const pickJob = (j: JobTitle) => { setJob(j); if (j !== "OTHER") setPerms(JOB_TITLE_PERMISSIONS[j]); };
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await api("/api/employees", { method: "POST", json: { ...form, phone: form.phone || null, permissions: perms, jobTitle: job, ...payJson(pay) } });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrors(err.fields ?? {});
      } else setError("Hesab yaradılmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Yeni işçi hesabı"
      onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="employee-form" disabled={busy || perms.length === 0}>Yarat</Button></>}
    >
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <form id="employee-form" onSubmit={submit} className="space-y-4">
        <Field label="Ad, soyad" error={errors.fullName}><Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
        <Field label="E-poçt (giriş üçün)" error={errors.email}><Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Müvəqqəti şifrə" hint="Ən azı 8 simvol. İşçi ilk girişdən sonra dəyişdirə bilər." error={errors.password}>
          <Input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label="Telefon"><PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /></Field>
        <JobPicker value={job} onPick={pickJob} />
        <PayFields value={pay} onChange={setPay} error={errors.payRate} />
        <PermissionChecks value={perms} onChange={setPerms} options={EMPLOYEE_PERMISSIONS} />
        {perms.length === 0 && <p className="text-xs text-rose-600">Ən azı bir icazə seçin</p>}
      </form>
    </Modal>
  );
}

function EditPermissionsModal({ employee, onClose, onSaved }: { employee: Employee; onClose: () => void; onSaved: () => void }) {
  const [perms, setPerms] = useState<Permission[]>(employee.permissions);
  const [job, setJob] = useState<JobTitle | null>(employee.jobTitle ?? null);
  const pickJob = (j: JobTitle) => { setJob(j); if (j !== "OTHER") setPerms(JOB_TITLE_PERMISSIONS[j]); };
  const [pay, setPay] = useState<Pay>({ type: employee.payType ?? "", rate: employee.payRate != null ? String(employee.payRate) : "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const p = payJson(pay);
      await api(`/api/employees/${employee.memberId}`, { method: "PUT", json: { permissions: perms, active: employee.active, jobTitle: job,
        payType: p.payType ?? "NONE", payRate: p.payRate } });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Yadda saxlanılmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title={`Vəzifə, maaş və icazələr — ${employee.fullName}`}
      onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="perm-form" disabled={busy}>Yadda saxla</Button></>}
    >
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <form id="perm-form" onSubmit={submit} className="space-y-4">
        <JobPicker value={job} onPick={pickJob} />
        <PayFields value={pay} onChange={setPay} />
        <PermissionChecks value={perms} onChange={setPerms} options={EMPLOYEE_PERMISSIONS} />
      </form>
    </Modal>
  );
}
