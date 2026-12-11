import { type PluginScreenProps, type PluginWorkspacePanelProps, useRpc, useTranslation, useWorkspace } from "@getpaseo/plugin/client";
import { copyText, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  aroundHit,
  type FoundCli,
  type FoundWorkspace,
  type Hit,
  importTalk,
  type Message,
  moreHits,
  searchTalks,
  type TalkRef,
  TOOL_NAMES,
  TOOLS,
} from "../shared/rpc.ts";
import { filtersOf, PERIODS, type Search, searchOf, WHO } from "./params.ts";
import { dateLabel, errorText, messages } from "./text.ts";
import { Button, type Themed } from "./ui.tsx";

const QUIET = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
/** Most folders offered as filters, picked by how many results ran there. */
const FOLDER_CHOICES = 8;

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function SearchScreen({ theme, layout, params, navigation, openSearch }: PluginScreenProps & { openSearch(search: Search): void }) {
  return <SearchView theme={theme} layout={layout} navigation={navigation} search={searchOf(params)} onSearch={openSearch} />;
}

/**
 * A search tab beside a workspace's agents. It finds conversations that ran in the workspace folder or below it, from
 * any workspace or terminal.
 */
export function SearchPanel({ theme, layout, navigation, workspaceId }: PluginWorkspacePanelProps) {
  const directory = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const [search, setSearch] = useState(() => searchOf({}));
  // The workspace is not known until Paseo has loaded the host's workspaces.
  if (!directory)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface0 }}>
        <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
      </View>
    );
  return <SearchView theme={theme} layout={layout} navigation={navigation} search={{ ...search, folder: directory }} onSearch={setSearch} inFolder={directory} />;
}

function SearchView({
  theme,
  layout,
  navigation,
  search: shown,
  onSearch,
  inFolder,
}: Themed &
  Pick<PluginScreenProps, "layout" | "navigation"> & {
    search: Search;
    onSearch(search: Search): void;
    /** The folder a workspace panel is fixed to. */
    inFolder?: string;
  }) {
  const { t, locale } = useTranslation(messages);
  const { foreground, foregroundMuted, border, surface0, statusDanger } = theme.colors;
  const now = useNow();
  const toast = useToast();
  const search = useRpc(searchTalks);
  const { data, error, isFetching } = useQuery({
    queryKey: ["search", shown],
    queryFn: () => search(filtersOf(shown)),
    enabled: shown.query.trim() !== "",
    ...QUIET,
  });
  const [text, setText] = useState(shown.query);
  const [typed, setTyped] = useState(shown.query);
  // Opening the screen again with another query also resets the field.
  if (typed !== shown.query) {
    setTyped(shown.query);
    setText(shown.query);
  }
  const change = (patch: Partial<Search>) => onSearch({ ...shown, query: text.trim(), ...patch });
  const copyResume = async ({ resume }: FoundCli) => {
    try {
      await copyText(resume);
      toast.show(t("copied"));
    } catch (failure) {
      toast.error(t("copyFailed", { error: errorText(failure, t) }));
    }
  };
  const label = { fontSize: 12, lineHeight: 28, color: foregroundMuted, minWidth: layout.compact ? 0 : 64 };
  const chips = (name: string, children: ReactNode, radio = true) => (
    <View
      accessibilityRole={radio ? "radiogroup" : undefined}
      accessibilityLabel={name}
      style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}
    >
      <Text style={label}>{name}</Text>
      {children}
    </View>
  );
  const section = (title: string, count: number, rows: ReactNode) =>
    count === 0 ? null : (
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ paddingHorizontal: 12, fontSize: 13, fontWeight: "500", color: foregroundMuted }}>
          {`${title}  ${count}`}
        </Text>
        {rows}
      </View>
    );
  const newest = <T extends { usedAt: number }>(items: readonly T[]) => [...items].sort((a, b) => b.usedAt - a.usedAt);
  const workspaces = newest(data?.workspaces ?? []);
  const cli = newest(data?.cli ?? []);
  // A search in one folder offers only that folder and the way back to any folder.
  const folders = shown.folder ? [shown.folder] : mostUsed([...workspaces, ...cli].map(({ folder }) => folder).filter(Boolean));
  // Rows remount for each search, so "Show all" does not carry over to the next one.
  const searchKey = JSON.stringify(shown);
  const workspaceRows = (items: FoundWorkspace[]) =>
    items.map((item) => (
      <ResultRow
        key={`${searchKey} ${item.workspaceId}`}
        theme={theme}
        title={item.title}
        detail={[toolsOf(item.talks), dateLabel(item.usedAt, now, locale)].join(" · ")}
        found={item}
        search={shown}
        now={now}
        onOpen={() => navigation?.openAgent({ agentId: item.agentId })}
        openLabel={t("open")}
      />
    ));
  const message = { paddingHorizontal: 12, fontSize: 14, lineHeight: 20, color: foregroundMuted };
  const submit = () => {
    if (text.trim()) change({ query: text.trim() });
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: surface0 }} contentContainerStyle={{ padding: layout.compact ? 16 : 24, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 760, gap: 24 }}>
        <View style={{ gap: 12, paddingHorizontal: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TextInput
              autoFocus={!shown.query || !layout.compact}
              accessibilityLabel={t("input")}
              placeholder={t("placeholder")}
              placeholderTextColor={foregroundMuted}
              value={text}
              onChangeText={setText}
              onSubmitEditing={submit}
              returnKeyType="search"
              style={{
                flex: 1,
                minWidth: 0,
                height: 40,
                paddingHorizontal: 12,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: border,
                fontSize: 14,
                color: foreground,
              }}
            />
            <Button theme={theme} label={t("search")} primary onPress={submit} />
          </View>
          {chips(
            t("filters.tools"),
            TOOLS.map((tool) => {
              const on = shown.tools.includes(tool);
              return (
                <Button
                  key={tool}
                  theme={theme}
                  label={TOOL_NAMES[tool]}
                  selected={on}
                  // At least one tool stays on.
                  disabled={on && shown.tools.length === 1}
                  onPress={() =>
                    change({ tools: on ? shown.tools.filter((name) => name !== tool) : TOOLS.filter((name) => name === tool || shown.tools.includes(name)) })
                  }
                />
              );
            }),
            false,
          )}
          {chips(
            t("filters.period"),
            PERIODS.map((period) => (
              <Button key={period} theme={theme} label={t(`period.${period}`)} selected={shown.period === period} radio onPress={() => change({ period })} />
            )),
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {chips(
              t("filters.who"),
              WHO.map((who) => <Button key={who} theme={theme} label={t(`who.${who}`)} selected={shown.who === who} radio onPress={() => change({ who })} />),
            )}
            {/* Tool output is neither a prompt nor a reply, so only "Prompts and replies" takes it. */}
            <Button
              theme={theme}
              label={t("output")}
              selected={shown.output && shown.who === "all"}
              disabled={shown.who !== "all"}
              onPress={() => change({ output: !shown.output })}
            />
          </View>
          {!inFolder && (shown.folder || folders.length > 1)
            ? chips(t("filters.folder"), [
                <Button key="" theme={theme} label={t("anyFolder")} selected={!shown.folder} radio onPress={() => change({ folder: "" })} />,
                ...folders.map((folder) => (
                  <Button
                    key={folder}
                    theme={theme}
                    label={lastFolder(folder)}
                    spokenLabel={folder}
                    selected={shown.folder === folder}
                    radio
                    onPress={() => change({ folder })}
                  />
                )),
              ])
            : null}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={{ ...message, color: statusDanger }}>
            {t("failed", { error: errorText(error, t) })}
          </Text>
        ) : null}
        {isFetching && !data ? (
          // Paseo's Loading fills the whole panel, so a row under the field shows progress instead.
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 }}>
            <ActivityIndicator size="small" color={foregroundMuted} />
            <Text style={{ ...message, paddingHorizontal: 0 }}>{t("searching")}</Text>
          </View>
        ) : null}
        {section(t("sections.workspaces"), workspaces.filter((item) => !item.archived).length, workspaceRows(workspaces.filter((item) => !item.archived)))}
        {section(t("sections.archived"), workspaces.filter((item) => item.archived).length, workspaceRows(workspaces.filter((item) => item.archived)))}
        {section(
          t("sections.cli"),
          cli.length,
          cli.map((item) => {
            const name = item.title || lastFolder(item.folder) || item.sessionId;
            return (
              <ResultRow
                key={`${searchKey} ${item.tool} ${item.sessionId}`}
                theme={theme}
                title={name}
                detail={[TOOL_NAMES[item.tool], lastFolder(item.folder), dateLabel(item.usedAt, now, locale)].filter(Boolean).join(" · ")}
                found={{ ...item, talks: [item] }}
                search={shown}
                now={now}
                onOpen={() => void copyResume(item)}
                openLabel={t("copy")}
                extra={
                  data?.importable.includes(item.tool) ? (
                    <ImportButton theme={theme} talk={item} title={name} onImported={(agentId) => navigation?.openAgent({ agentId })} />
                  ) : null
                }
              />
            );
          }),
        )}
        {shown.query === "" ? <Text style={message}>{inFolder ? t("introFolder", { folder: inFolder }) : t("intro")}</Text> : null}
        {data && workspaces.length === 0 && cli.length === 0 ? <Text style={message}>{t("none")}</Text> : null}
      </View>
    </ScrollView>
  );
}

const lastFolder = (folder: string) => folder.split("/").filter(Boolean).pop() ?? "";
const toolsOf = (talks: readonly TalkRef[]) => [...new Set(talks.map((talk) => TOOL_NAMES[talk.tool]))].join(", ");

/** The folders that occur most often, up to FOLDER_CHOICES. */
function mostUsed(folders: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const folder of folders) counts.set(folder, (counts.get(folder) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, FOLDER_CHOICES)
    .map(([folder]) => folder);
}

function ImportButton({ theme, talk, title, onImported }: Themed & { talk: TalkRef; title: string; onImported(agentId: string): void }) {
  const { t } = useTranslation(messages);
  const toast = useToast();
  const client = useQueryClient();
  const run = useRpc(importTalk);
  const importing = useMutation({
    mutationFn: () => run({ tool: talk.tool, sessionId: talk.sessionId }),
    onSuccess: ({ agentId }) => {
      toast.show(t("imported"));
      // The conversation now belongs to an agent, so searches group it under its workspace.
      void client.invalidateQueries({ queryKey: ["search"] });
      onImported(agentId);
    },
    onError: (failure) => {
      toast.error(t("importFailed", { error: errorText(failure, t) }));
      // The results may be out of date, for example when the record is gone. An import that timed out can still finish
      // later, so its message says to check the agent list first.
      void client.invalidateQueries({ queryKey: ["search"] });
    },
  });
  const label = importing.isPending ? t("importing") : t("import");
  return <Button theme={theme} label={label} spokenLabel={`${title} ${label}`} disabled={importing.isPending} onPress={() => importing.mutate()} />;
}

function ResultRow({
  theme,
  title,
  detail,
  found,
  search,
  now,
  openLabel,
  onOpen,
  extra = null,
}: Themed & {
  title: string;
  detail: string;
  found: { hits: Hit[]; more: boolean; talks: TalkRef[] };
  search: Search;
  now: number;
  openLabel: string;
  onOpen(): void;
  extra?: ReactNode;
}) {
  const { t } = useTranslation(messages);
  const { foreground, foregroundMuted, statusDanger } = theme.colors;
  const [hovered, setHovered] = useState(false);
  const [all, setAll] = useState(false);
  const findAll = useRpc(moreHits);
  const more = useQuery({
    queryKey: ["hits", search, found.talks],
    queryFn: () => findAll({ ...filtersOf(search), talks: found.talks }),
    enabled: all,
    ...QUIET,
  });
  const hits = all && more.data ? more.data.hits : found.hits;
  const toggle = !all ? t("showAll") : more.isFetching && !more.data ? t("loading") : t("collapse");
  const small = { fontSize: 12, lineHeight: 19, color: foregroundMuted };
  return (
    <View style={{ gap: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title} ${openLabel}`}
        onPress={onOpen}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingBottom: 4, paddingHorizontal: 12, borderRadius: 8, backgroundColor: hovered ? theme.colors.surface1 : "transparent" }}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "500", color: foreground }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ ...small, flexShrink: 1 }}>
          {detail}
        </Text>
      </Pressable>
      {hits.map((hit) => (
        <HitRow key={`${hit.tool} ${hit.sessionId} ${hit.at} ${hit.who}`} theme={theme} hit={hit} title={title} now={now} />
      ))}
      {found.more || extra ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingLeft: 24, paddingTop: 4 }}>
          {more.error ? <Text style={{ ...small, color: statusDanger }}>{t("moreFailed", { error: errorText(more.error, t) })}</Text> : null}
          {all && more.data?.cut ? <Text style={small}>{t("cut")}</Text> : null}
          {found.more ? <Button theme={theme} label={toggle} spokenLabel={`${title} ${toggle}`} onPress={() => setAll(!all)} /> : null}
          {extra}
        </View>
      ) : null}
    </View>
  );
}

/** One match. Pressing it shows the prompts and replies around it. */
function HitRow({ theme, hit, title, now }: Themed & { hit: Hit; title: string; now: number }) {
  const { t, locale } = useTranslation(messages);
  const { foreground, foregroundMuted } = theme.colors;
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const small = { fontSize: 12, lineHeight: 19, color: foregroundMuted };
  return (
    <View>
      <Pressable
        role="button"
        aria-label={`${title} ${t(`speaker.${hit.who}`)} ${dateLabel(hit.at, now, locale)} ${t("around")}`}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={{ flexDirection: "row", gap: 10, paddingVertical: 3, paddingLeft: 24, paddingRight: 12, borderRadius: 6, backgroundColor: hovered ? theme.colors.surface1 : "transparent" }}
      >
        <Text style={small}>{t(`speaker.${hit.who}`)}</Text>
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 13, lineHeight: 19, color: foreground }}>
          {hit.parts.map((part, at) =>
            at % 2 === 1 ? (
              <Text key={at} style={{ fontWeight: "700" }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}
        </Text>
        <Text style={small}>{dateLabel(hit.at, now, locale)}</Text>
      </Pressable>
      {open ? <Around theme={theme} hit={hit} now={now} /> : null}
    </View>
  );
}

function Around({ theme, hit, now }: Themed & { hit: Hit; now: number }) {
  const { t, locale } = useTranslation(messages);
  const { accent, border, foreground, foregroundMuted, statusDanger } = theme.colors;
  const read = useRpc(aroundHit);
  const { data, error } = useQuery({
    queryKey: ["around", hit.tool, hit.sessionId, hit.at],
    queryFn: () => read({ tool: hit.tool, sessionId: hit.sessionId, at: hit.at }),
    ...QUIET,
  });
  const small = { fontSize: 12, lineHeight: 19, color: foregroundMuted };
  const frame = { marginLeft: 24, marginRight: 12, marginVertical: 6, gap: 8 };
  if (error) return <Text style={{ ...small, ...frame, color: statusDanger }}>{t("aroundFailed", { error: errorText(error, t) })}</Text>;
  if (!data) return <ActivityIndicator size="small" color={foregroundMuted} style={{ ...frame, alignSelf: "flex-start" }} />;
  const line = ({ who, at, text }: Message, self: boolean) => (
    <View key={`${at} ${who} ${self}`} style={{ flexDirection: "row", gap: 10, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: self ? accent : border }}>
      <Text style={small}>{t(`speaker.${who}`)}</Text>
      <Text selectable style={{ flex: 1, fontSize: 13, lineHeight: 19, color: self ? foreground : foregroundMuted }}>
        {text}
      </Text>
      <Text style={small}>{dateLabel(at, now, locale)}</Text>
    </View>
  );
  // A tool output is not kept with the messages, so its excerpt stands in for it.
  const self = hit.who === "output" && data.self.length === 0 ? [{ who: hit.who, at: hit.at, text: hit.parts.join("") }] : data.self;
  return (
    <View accessibilityLiveRegion="polite" style={frame}>
      {data.before.map((said) => line(said, false))}
      {self.map((said) => line(said, true))}
      {data.after.map((said) => line(said, false))}
    </View>
  );
}
