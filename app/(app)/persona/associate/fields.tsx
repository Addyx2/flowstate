"use client";

import { useState } from "react";

import { Field, inputClass } from "@/components/ui";

type Option = { id: string; name: string };

function Pick({
  label,
  name,
  none,
  options,
}: {
  label: string;
  name: string;
  /** The "any" choice; left out when one has to be picked. */
  none?: string;
  options: Option[];
}) {
  return (
    <Field label={label}>
      <select
        name={name}
        defaultValue=""
        required={!none}
        className={inputClass}
      >
        <option value="" disabled={!none}>
          {none ?? "Choose…"}
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** A new watch: only the questions that kind of watch needs. */
export function WatchFields({
  types,
  carers,
  packages,
}: {
  types: Record<string, { label: string; needs: string }>;
  carers: Option[];
  packages: Option[];
}) {
  const [type, setType] = useState("NOT_CHECKED_IN");
  const needs = types[type]?.needs;
  return (
    <>
      <Field label="Tell me when">
        <select
          name="watchType"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className={inputClass}
        >
          {Object.entries(types).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </Field>
      <div key={type} className="grid gap-3 sm:grid-cols-2">
        {needs === "pair" ? (
          <>
            <Pick label="Carer" name="carerId" options={carers} />
            <Pick label="Package" name="packageId" options={packages} />
          </>
        ) : null}
        {needs === "either" ? (
          <>
            <Pick
              label="Package"
              name="packageId"
              none="Not a particular one"
              options={packages}
            />
            <Pick
              label="Carer"
              name="carerId"
              none="Not a particular one"
              options={carers}
            />
          </>
        ) : null}
        {needs === "hours" ? (
          <>
            <Pick
              label="Package"
              name="packageId"
              none="Any Package"
              options={packages}
            />
            <Field label="Hours before it starts">
              <input
                name="hours"
                type="number"
                required
                min={1}
                max={168}
                defaultValue={24}
                className={inputClass}
              />
            </Field>
          </>
        ) : null}
        {needs === "days" ? (
          <>
            <Pick label="Carer" name="carerId" none="Anyone" options={carers} />
            <Field label="Days before it expires">
              <input
                name="days"
                type="number"
                required
                min={1}
                max={120}
                defaultValue={30}
                className={inputClass}
              />
            </Field>
          </>
        ) : null}
      </div>
      <p className="text-[13px] text-muted">
        {needs === "either" ? "Choose a Package, a carer or both. " : ""}
        It tells you once; you can start it again afterwards.
      </p>
    </>
  );
}

/** When a routine runs; the day is only asked for weekly ones. */
export function ScheduleFields({
  cadences,
  weekdays,
}: {
  cadences: Record<string, string>;
  weekdays: string[];
}) {
  const [cadence, setCadence] = useState("WEEKDAYS");
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="When">
        <select
          name="cadence"
          value={cadence}
          onChange={(e) => setCadence(e.target.value)}
          className={inputClass}
        >
          {Object.entries(cadences).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      {cadence === "WEEKLY" ? (
        <Field label="Day">
          <select name="weekday" defaultValue="1" className={inputClass}>
            {weekdays.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Time (UK)">
        <input
          name="time"
          type="time"
          required
          defaultValue="07:30"
          className={inputClass}
        />
      </Field>
    </div>
  );
}
