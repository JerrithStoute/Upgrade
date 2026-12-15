"use client";

import { useActionState } from "react";
import { Field, SubmitButton } from "@/components/ui";
import { FormNote } from "@/components/auth-card";
import { uploadAiModels, type AiModelsState } from "./actions";

/** Up to three files (rooms, walls, lines) and the scorecard as typed. */
export function UploadAiModelsForm() {
  const [state, action] = useActionState<AiModelsState, FormData>(uploadAiModels, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Rooms model (.onnx)" htmlFor="rooms">
          <input id="rooms" name="rooms" type="file" accept=".onnx" className="block w-full text-sm" />
        </Field>
        <Field label="Walls model (.onnx)" htmlFor="walls">
          <input id="walls" name="walls" type="file" accept=".onnx" className="block w-full text-sm" />
        </Field>
        <Field label="Lines (.json)" htmlFor="lines">
          <input id="lines" name="lines" type="file" accept=".json" className="block w-full text-sm" />
        </Field>
      </div>
      <Field label="Scorecard note" htmlFor="note" hint="Shown with the set, to compare before switching back.">
        <input id="note" name="note" className="input" maxLength={500} placeholder="real_holdout 223 / 31 · fresh_1204 33 / 6" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton pendingText="Uploading…">Upload and use</SubmitButton>
        {state?.done ? <span className="text-sm text-emerald-700">{state.done}</span> : null}
      </div>
      <FormNote error={state?.error} />
    </form>
  );
}
