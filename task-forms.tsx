"use client";
import { ActionForm, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/form";
import { Card } from "@/components/ui";
import type { Task } from "@/db/schema";
import type { ActionState } from "@/lib/action-state";
import { PRIORITIES, TASK_STATUSES } from "@/lib/projects";

type Opt = { id: string; name: string };

/** One-line task entry that clears itself after adding. */
export function QuickTaskForm({
  action,
  staff,
  defaultAssigneeId,
  hidden = {},
  projects,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  staff: Opt[];
  defaultAssigneeId: string;
  hidden?: Record<string, string>;
  projects?: { id: string; label: string }[];
}) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-3">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Input name="title" label="New task" required placeholder="What needs doing?" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Input name="dueDate" label="Due" type="date" />
        <Select name="assigneeId" label="For" options={staff.map((s) => ({ value: s.id, label: s.name }))} defaultValue={defaultAssigneeId} />
        <Select name="priority" label="Priority" options={PRIORITIES.map((p) => ({ value: p.value, label: p.label }))} defaultValue="NORMAL" />
        {projects ? (
          <Select name="projectId" label="Project" placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.label }))} />
        ) : (
          <div className="flex items-end">
            <SubmitButton className="w-full">Add task</SubmitButton>
          </div>
        )}
      </div>
      {projects && (
        <div className="flex justify-end">
          <SubmitButton>Add task</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

/** Full task form (edit page). */
export function TaskForm({
  action,
  task,
  staff,
  projects,
  customers,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  task?: Task;
  staff: Opt[];
  projects: { id: string; label: string }[];
  customers: Opt[];
}) {
  const checklistText = (task?.checklist ?? []).map((c) => `${c.done ? "[x] " : ""}${c.text}`).join("\n");
  return (
    <ActionForm action={action}>
      {/* Keep the link to an enquiry when editing */}
      <input type="hidden" name="leadId" value={task?.leadId ?? ""} />
      <Card className="space-y-4 p-4 sm:p-6">
        <Input name="title" label="Task" required defaultValue={task?.title} />
        <FormGrid>
          <Select name="status" label="Status" options={TASK_STATUSES.map((s) => ({ value: s.value, label: s.label }))} defaultValue={task?.status ?? "TODO"} />
          <Select name="priority" label="Priority" options={PRIORITIES.map((p) => ({ value: p.value, label: p.label }))} defaultValue={task?.priority ?? "NORMAL"} />
          <Input name="dueDate" label="Due date" type="date" defaultValue={task?.dueDate ?? ""} />
          <Select name="assigneeId" label="Assigned to" placeholder="Unassigned" options={staff.map((s) => ({ value: s.id, label: s.name }))} defaultValue={task?.assigneeId ?? ""} />
          <Select name="projectId" label="Project" placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.label }))} defaultValue={task?.projectId ?? ""} />
          <Select
            name="customerId"
            label="Customer"
            placeholder="None"
            options={customers.map((c) => ({ value: c.id, label: c.name }))}
            defaultValue={task?.customerId ?? ""}
            help="Ignored when a project is chosen (the project's customer is used)."
          />
        </FormGrid>
        <Textarea name="notes" label="Notes" rows={4} defaultValue={task?.notes} />
        <Textarea
          name="checklistText"
          label="Checklist"
          rows={5}
          defaultValue={checklistText}
          placeholder={"One item per line\n[x] at the start marks an item done"}
          help="One item per line. Tick items off on the task page."
        />
      </Card>
      <div className="flex justify-end">
        <SubmitButton>{task ? "Save task" : "Add task"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
