// The provider's status and Settings face: Vibe's tools, its program, idle time, and the model list.
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import {
  type Access,
  ErrorLine,
  InputRow,
  RowList,
  RowNote,
  SwitchRow,
  type ThingSettingsProps,
  useAction,
  useMessages,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import {
  ModelsRefreshedRow,
  ModelsRow,
} from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";

import {
  MAX_IDLE_MINUTES,
  type VibeModels,
  type VibeSettings,
  type VibeSettingsChange,
} from "./contract.ts";
import { messages } from "./messages.ts";

export const STATUS_READ = ["info"] as const;
export const SETTINGS_READ = [
  "info",
  "models",
  "modelsRefreshedAt",
  "settings",
  "commandPath",
] as const;

type Edit = Access<typeof VibeModels.contract, "edit"> | undefined;

/** The provider's status line. */
export function VibeModelsStatus({
  held,
}: ThingSettingsProps<typeof VibeModels, typeof STATUS_READ>) {
  const { t } = useMessages(messages);
  return (
    <Text data-vibe-status={held.data.info.status}>{t("modelsStatus")}</Text>
  );
}

/** The settings, the models, their last refresh and any catalog error. */
export function VibeModelsSettings({
  held,
  readOnly,
}: ThingSettingsProps<typeof VibeModels, typeof SETTINGS_READ>) {
  const { commandPath, info, models, modelsRefreshedAt, settings } = held.data;
  const manage = readOnly ? undefined : held.can.manage;
  const refresh = manage?.refreshModels;
  const refreshing = useAction(manage);
  return (
    <Stack align="stretch" gap="small">
      <VibeOptions
        commandPath={commandPath}
        edit={readOnly ? undefined : held.can.edit}
        settings={settings}
      />
      <RowList>
        <ModelsRow models={models.rows} providerName={info.providerName} />
        <ModelsRefreshedRow
          refresh={
            refresh === undefined
              ? undefined
              : {
                  run: () => void refreshing.run((ctx) => refresh({}, ctx)),
                  pending: refreshing.pending,
                }
          }
          refreshedAt={modelsRefreshedAt}
        />
      </RowList>
      <ErrorLine text={refreshing.error} />
      {info.catalog.kind === "failed" ? (
        <ErrorLine text={info.catalog.details} />
      ) : null}
    </Stack>
  );
}

/** The four settings, editable with Edit and read-only without. */
export function VibeOptions({
  commandPath,
  edit,
  settings,
}: {
  readonly commandPath: string;
  readonly edit: Edit;
  readonly settings: VibeSettings;
}) {
  const { t } = useMessages(messages);
  const action = useAction(edit);
  const turn = (change: VibeSettingsChange) =>
    void action.run((ctx) => edit!.configure(change, ctx));
  return (
    <Stack align="stretch" gap="small">
      <RowList>
        <SwitchRow
          checked={settings.ownTools}
          data={{ "data-vibe-own-tools": String(settings.ownTools) }}
          description={t("ownToolsHint")}
          disabled={action.pending}
          label={t("ownTools")}
          {...(edit === undefined
            ? {}
            : { onChange: (ownTools: boolean) => turn({ ownTools }) })}
        />
        <SwitchRow
          checked={settings.autoApprove}
          data={{ "data-vibe-auto-approve": String(settings.autoApprove) }}
          description={
            settings.ownTools
              ? t("autoApproveHint")
              : `${t("autoApproveHint")} ${t("autoApproveIdle")}`
          }
          disabled={action.pending}
          label={t("autoApprove")}
          {...(edit === undefined
            ? {}
            : { onChange: (autoApprove: boolean) => turn({ autoApprove }) })}
        />
      </RowList>
      <ErrorLine text={action.error} />
      <VibeField
        change={(command) => ({ command })}
        edit={edit}
        field="command"
        hint={t("commandHint")}
        invalid={(typed) =>
          typed === "" || typed.startsWith("/")
            ? undefined
            : t("commandInvalid")
        }
        label={t("command")}
        placeholder={commandPath}
        value={settings.command}
      />
      <VibeField
        change={(typed) => ({ idleMinutes: Number(typed) })}
        edit={edit}
        field="idle-minutes"
        hint={t("idleMinutesHint")}
        invalid={(typed) =>
          /^[1-9]\d*$/.test(typed) && Number(typed) <= MAX_IDLE_MINUTES
            ? undefined
            : t("idleMinutesInvalid")
        }
        label={t("idleMinutes")}
        value={String(settings.idleMinutes)}
      />
    </Stack>
  );
}

/** One typed setting with its own Save. */
function VibeField({
  change,
  edit,
  field,
  hint,
  invalid,
  label,
  placeholder,
  value,
}: {
  readonly field: string;
  readonly label: string;
  readonly hint: string;
  readonly value: string;
  readonly edit: Edit;
  readonly change: (typed: string) => VibeSettingsChange;
  readonly invalid: (typed: string) => string | undefined;
  readonly placeholder?: string;
}) {
  const { t } = useMessages(messages);
  const action = useAction(edit);
  const [draft, setDraft] = useState<string>();
  const typed = (draft ?? value).trim();
  const dirty = typed !== value;
  const problem = dirty ? invalid(typed) : undefined;
  const save = async () => {
    if (
      edit === undefined ||
      !dirty ||
      problem !== undefined ||
      action.pending
    ) {
      return;
    }
    const result = await action.run((ctx) =>
      edit.configure(change(typed), ctx),
    );
    if (result.kind === "done") {
      setDraft((current) => (current === draft ? undefined : current));
    }
  };
  if (edit === undefined) {
    return (
      <RowList>
        <ValueRow
          data={{ [`data-vibe-${field}`]: value }}
          label={label}
          value={value}
        />
      </RowList>
    );
  }
  return (
    <Stack align="stretch" gap="small">
      <RowList>
        <InputRow
          data={{ [`data-vibe-${field}`]: value }}
          end={
            <Button
              aria-label={`${t("save")}: ${label}`}
              disabled={!dirty || problem !== undefined}
              hierarchy="secondary"
              onClick={() => void save()}
              pending={action.pending}
            >
              {t("save")}
            </Button>
          }
          label={label}
          onChange={setDraft}
          onSubmit={() => void save()}
          placeholder={placeholder}
          value={draft ?? value}
        />
      </RowList>
      <RowNote>{hint}</RowNote>
      <ErrorLine text={problem ?? action.error} />
    </Stack>
  );
}
