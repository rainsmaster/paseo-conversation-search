import { type PluginScreenProps, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { copyText, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { type FoundCli, type FoundWorkspace, type Hit, importTalk, moreHits, searchTalks, type TalkRef, TOOLS } from "../shared/rpc.ts";
import { filtersOf, PERIODS, type Search, searchOf, WHO } from "./params.ts";
import { dateLabel, errorText, messages, TOOL_NAMES } from "./text.ts";
import { Button, type Themed } from "./ui.tsx";

const QUIET = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function SearchScreen({ theme, layout, params, navigation, openSearch }: PluginScreenProps & { openSearch(search: Search): void }) {
  const { t, locale } = useTranslation(messages);
  const { foreground, foregroundMuted, border, surface0, statusDanger } = theme.colors;
  const shown = searchOf(params);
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
  const change = (patch: Partial<Search>) => openSearch({ ...shown, query: text.trim(), ...patch });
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
  const cli = newest(data?.cli ?? []);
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
          {chips(
            t("filters.who"),
            WHO.map((who) => <Button key={who} theme={theme} label={t(`who.${who}`)} selected={shown.who === who} radio onPress={() => change({ who })} />),
          )}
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
        {shown.query === "" ? <Text style={message}>{t("intro")}</Text> : null}
        {data && workspaces.length === 0 && cli.length === 0 ? <Text style={message}>{t("none")}</Text> : null}
      </View>
    </ScrollView>
  );
}

const lastFolder = (folder: string) => folder.split("/").filter(Boolean).pop() ?? "";
const toolsOf = (talks: readonly TalkRef[]) => [...new Set(talks.map((talk) => TOOL_NAMES[talk.tool]))].join(", ");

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
  const { t, locale } = useTranslation(messages);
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
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title} ${openLabel}`}
        onPress={onOpen}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={{ gap: 4, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, backgroundColor: hovered ? theme.colors.surface1 : "transparent" }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "500", color: foreground }}>
            {title}
          </Text>
          <Text numberOfLines={1} style={{ ...small, flexShrink: 1 }}>
            {detail}
          </Text>
        </View>
        {hits.map((hit, index) => (
          <View key={index} style={{ flexDirection: "row", gap: 10, paddingLeft: 12 }}>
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
          </View>
        ))}
      </Pressable>
      {found.more || extra ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingLeft: 24 }}>
          {more.error ? <Text style={{ ...small, color: statusDanger }}>{t("moreFailed", { error: errorText(more.error, t) })}</Text> : null}
          {all && more.data?.cut ? <Text style={small}>{t("cut")}</Text> : null}
          {found.more ? <Button theme={theme} label={toggle} spokenLabel={`${title} ${toggle}`} onPress={() => setAll(!all)} /> : null}
          {extra}
        </View>
      ) : null}
    </View>
  );
}
