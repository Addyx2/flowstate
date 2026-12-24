"use client";

import { useState } from "react";

import { ActionForm } from "@/components/ActionForm";
import { ObjectPicker } from "@/components/assist/ObjectPicker";
import { inputClass } from "@/components/ui";
import type { ObjectRef } from "@/lib/object-kinds";

import { addTask } from "./actions";

/** A task for your Rounds, maybe on one object. */
export function AddTask() {
  const [objects, setObjects] = useState<ObjectRef[]>([]);
  const o = objects.at(-1);
  return (
    <ActionForm action={addTask} submit="Add to Rounds">
      <input
        name="title"
        required
        maxLength={160}
        placeholder="e.g. Chase Sarah's DBS renewal"
        className={inputClass}
        aria-label="Task"
      />
      <input type="date" name="dueOn" className={inputClass} aria-label="Due" />
      <ObjectPicker
        value={o ? [o] : []}
        onChange={(next) => setObjects(next.slice(-1))}
      />
      <input type="hidden" name="objectKind" value={o?.kind ?? ""} />
      <input type="hidden" name="objectId" value={o?.id ?? ""} />
    </ActionForm>
  );
}
