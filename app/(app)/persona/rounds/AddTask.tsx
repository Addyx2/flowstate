"use client";

import { useState } from "react";

import { ActionForm } from "@/components/ActionForm";
import { ObjectChips, ObjectPicker } from "@/components/assist/ObjectPicker";
import { Field, inputClass } from "@/components/ui";
import type { ObjectRef } from "@/lib/object-kinds";

import { addTask } from "./actions";

/** A task for your Rounds, maybe on one object. */
export function AddTask() {
  const [objects, setObjects] = useState<ObjectRef[]>([]);
  const o = objects.at(-1);
  return (
    <ActionForm action={addTask} submit="Add task">
      <input
        name="title"
        required
        maxLength={160}
        placeholder="e.g. Chase Sarah's DBS renewal"
        className={inputClass}
        aria-label="Task"
      />
      <Field label="Due (optional)">
        <input type="date" name="dueOn" className={inputClass} />
      </Field>
      <ObjectChips value={o ? [o] : []} onChange={setObjects} />
      <div className="relative">
        <ObjectPicker
          value={o ? [o] : []}
          onChange={(next) => setObjects(next.slice(-1))}
          label={o ? "Change what it's about" : "What it's about (optional)"}
        />
      </div>
      <input type="hidden" name="objectKind" value={o?.kind ?? ""} />
      <input type="hidden" name="objectId" value={o?.id ?? ""} />
    </ActionForm>
  );
}
