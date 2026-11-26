import {
  Alert,
  Box,
  Button,
  FileInput,
  Group,
  Modal,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDownload } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { languageDisplayName } from "../../../src/shared/languages.ts";
import type { ProjectOverview } from "../../../src/shared/overview.ts";
import { del, get, patch, post, upload } from "../api/client.ts";
import type { Book, Job, Pair, ProjectDetail } from "../api/types.ts";
import { useJobs } from "../components/JobsIndicator.tsx";
import { ListLoading } from "../components/Loading.tsx";
import { PageHeader, Section } from "../components/PageHeader.tsx";
import { StageMark } from "../components/StageMark.tsx";
import { displayTitle, plural, withArticle } from "../lib/format.ts";
import { bookStanding, pairStanding, type Standing } from "../lib/standing.ts";
import { LanguageNotesPanel } from "./project/LanguageNotesPanel.tsx";
import { UsagePanel } from "./project/UsagePanel.tsx";

export function useProject(pid: string) {
  return useQuery({
    queryKey: ["project", pid],
    queryFn: () => get<ProjectDetail>(`/api/projects/${pid}`),
    enabled: Boolean(pid),
  });
}

/**
 * Open questions, passages that need attention and style rules, counted on
 * the server from the files. With a book id, only that book (for the sidebar).
 * The key sits under the project's, so every change to the project refreshes it.
 */
export function useOverview(pid: string, bookId?: string) {
  return useQuery({
    queryKey: ["project", pid, "overview", bookId ?? "all"],
    queryFn: () =>
      get<ProjectOverview>(`/api/projects/${pid}/overview${bookId ? `?book=${bookId}` : ""}`),
    enabled: Boolean(pid),
  });
}

/** The name of the project's source language: "English", "German". */
export function useSourceName(pid: string): string {
  const project = useProject(pid).data?.project;
  return project ? languageDisplayName(project.sourceLang) : "original";
}

function UploadPairModal({
  pid,
  opened,
  onClose,
}: {
  pid: string;
  opened: boolean;
  onClose: () => void;
}) {
  const sourceName = useSourceName(pid);
  const client = useQueryClient();
  const navigate = useNavigate();
  const [source, setSource] = useState<File | null>(null);
  const [target, setTarget] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal opened={opened} onClose={onClose} title="Add a reference pair">
      <Stack>
        <Text size="sm" c="dimmed">
          {withArticle(sourceName)} book and its published human translation, both as DRM-free EPUB
          files. The AI learns the translator's choices from them.
        </Text>
        <FileInput
          label={`${sourceName} original`}
          placeholder="Choose an EPUB file"
          accept=".epub,application/epub+zip"
          value={source}
          onChange={setSource}
        />
        <FileInput
          label="Published translation"
          placeholder="Choose an EPUB file"
          accept=".epub,application/epub+zip"
          value={target}
          onChange={setTarget}
        />
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!source || !target}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const form = new FormData();
                form.set("source", source!);
                form.set("target", target!);
                const res = await upload<{ pair: Pair }>(`/api/projects/${pid}/pairs`, form);
                await client.invalidateQueries({ queryKey: ["project", pid] });
                onClose();
                navigate(`/projects/${pid}/pairs/${res.pair.id}/alignment`);
              } catch (e) {
                notifications.show({
                  color: "red",
                  title: "Couldn't add the pair",
                  message: (e as Error).message,
                });
              } finally {
                setBusy(false);
              }
            }}
          >
            Add pair
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function UploadBookModal({
  pid,
  opened,
  onClose,
}: {
  pid: string;
  opened: boolean;
  onClose: () => void;
}) {
  const source = useSourceName(pid);
  const client = useQueryClient();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal opened={opened} onClose={onClose} title="Add a book to translate">
      <Stack>
        <FileInput
          label={`${source} book`}
          description="A DRM-free EPUB file."
          placeholder="Choose an EPUB file"
          accept=".epub,application/epub+zip"
          value={file}
          onChange={setFile}
        />
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!file}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const form = new FormData();
                form.set("file", file!);
                const res = await upload<{ book: Book }>(`/api/projects/${pid}/books`, form);
                await client.invalidateQueries({ queryKey: ["project", pid] });
                onClose();
                navigate(`/projects/${pid}/books/${res.book.id}/setup`);
              } catch (e) {
                notifications.show({
                  color: "red",
                  title: "Couldn't add the book",
                  message: (e as Error).message,
                });
              } finally {
                setBusy(false);
              }
            }}
          >
            Add book
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** A book or pair in the project list: its title, where it stands, and the next step. */
function Row({ to, title, standing }: { to: string; title: string; standing: Standing }) {
  const next = standing.next;
  return (
    <div className="tr-row">
      <div style={{ minWidth: 0 }}>
        <Link to={to} className="tr-row-title">
          {title}
        </Link>
        <div className="tr-row-standing" data-state={standing.mark}>
          <StageMark state={standing.mark} />
          <span>{standing.text}</span>
        </div>
      </div>
      {next &&
        (next.href ? (
          <Button
            component="a"
            href={next.href}
            download={next.fileName}
            variant="default"
            leftSection={<IconDownload size={16} stroke={1.8} />}
          >
            {next.label}
          </Button>
        ) : (
          <Button component={Link} to={next.to ?? to} variant={next.primary ? "filled" : "default"}>
            {next.label}
          </Button>
        ))}
    </div>
  );
}

function Overview({
  detail,
  jobs,
  onAddBook,
  onAddPair,
}: {
  detail: ProjectDetail;
  jobs: Job[];
  onAddBook: () => void;
  onAddPair: () => void;
}) {
  const { project, pairs, books } = detail;
  const base = `/projects/${project.id}`;
  const counts = useOverview(project.id).data;
  return (
    <>
      <PageHeader
        title={project.name}
        description={`Translates books from ${languageDisplayName(project.sourceLang)} into ${project.targetLangName}, consistent with the reference pairs below.`}
        actions={
          <>
            <Button variant="default" onClick={onAddPair}>
              Add reference pair
            </Button>
            <Button onClick={onAddBook}>Add book</Button>
          </>
        }
      />
      <Box>
        <Section
          title="Books"
          description="Each book is read first, then translated and built as a new EPUB."
        >
          {books.length === 0 ? (
            <Text size="md" c="dimmed">
              No books yet. Add the {languageDisplayName(project.sourceLang)} book you want
              translated.
            </Text>
          ) : (
            <div>
              {books.map((b) => (
                <Row
                  key={b.id}
                  to={`${base}/books/${b.id}`}
                  title={displayTitle(b.title)}
                  standing={bookStanding(b, counts?.books[b.id], jobs, base)}
                />
              ))}
            </div>
          )}
        </Section>
        <Section
          title="Reference pairs"
          description={`${languageDisplayName(project.sourceLang)} books with their published translations. Names, terms and style are learned from them.`}
        >
          {pairs.length === 0 ? (
            <Text size="md" c="dimmed">
              No reference pairs yet. They're optional, but with them the translation follows the
              choices of earlier human translators.
            </Text>
          ) : (
            <div>
              {pairs.map((p) => (
                <Row
                  key={p.id}
                  to={`${base}/pairs/${p.id}`}
                  title={displayTitle(p.title)}
                  standing={pairStanding(p, counts?.pairs[p.id], jobs, base)}
                />
              ))}
            </div>
          )}
        </Section>
      </Box>
    </>
  );
}

function ProjectOptions({ detail }: { detail: ProjectDetail }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { project } = detail;
  const [name, setName] = useState(project.name);
  const save = async (body: Record<string, unknown>) => {
    try {
      await patch(`/api/projects/${project.id}`, body);
      await client.invalidateQueries({ queryKey: ["project", project.id] });
      await client.invalidateQueries({ queryKey: ["projects"] });
    } catch (e) {
      notifications.show({ color: "red", title: "Couldn't save", message: (e as Error).message });
    }
  };
  return (
    <>
      <PageHeader
        context={project.name}
        contextTo={`/projects/${project.id}`}
        title="Project settings"
      />
      <Box maw={720}>
        <Section title="Name">
          <Group align="flex-end">
            <TextInput
              aria-label="Project name"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button
              variant="default"
              disabled={name === project.name || !name.trim()}
              onClick={() => save({ name })}
            >
              Rename
            </Button>
          </Group>
        </Section>
        <Section
          title="Languages"
          description="Set when the project was created. To translate between other languages, create a new project."
        >
          <Text size="sm">
            From {languageDisplayName(project.sourceLang)} into {project.targetLangName}
          </Text>
        </Section>
        <Section title="Dialogue">
          <Switch
            label="Dialogue starts its own paragraph"
            description={`The translator may split a paragraph where ${project.targetLangName} dialogue needs a new one, for example narration followed by speech. The built book shows the parts as separate paragraphs, with a no-break space after the dash that opens a line of dialogue, as in printed books. A line break you type in a translation splits it the same way.`}
            checked={project.options.dialogueParagraphs ?? false}
            onChange={(e) => save({ dialogueParagraphs: e.currentTarget.checked })}
          />
        </Section>
        <Section title="Review">
          <Switch
            label="Pause for review after each phase"
            description="Finished phases wait for you to check the knowledge base before the next one starts."
            checked={project.options.pauseAfterPhase}
            onChange={(e) => save({ pauseAfterPhase: e.currentTarget.checked })}
          />
        </Section>
        <Section
          title="Saved AI answers"
          description="Answers that passed the checks are kept and reused when exactly the same request repeats. Clear them to make every step ask again."
        >
          <Button
            variant="default"
            onClick={async () => {
              const res = await post<{ removed: number }>(
                `/api/projects/${project.id}/cache/clear`,
              );
              notifications.show({ message: `Cleared ${plural(res.removed, "saved answer")}.` });
            }}
          >
            Clear saved answers
          </Button>
        </Section>
        <Section
          title="Delete project"
          description="Deletes the project folder with all its books, knowledge bases and translations. This can't be undone."
        >
          <Button
            color="red"
            variant="outline"
            onClick={async () => {
              if (
                !window.confirm(
                  `Delete "${project.name}" with all its books, knowledge bases and translations?`,
                )
              )
                return;
              try {
                await del(`/api/projects/${project.id}`);
                await client.invalidateQueries({ queryKey: ["projects"] });
                navigate("/projects");
              } catch (e) {
                notifications.show({
                  color: "red",
                  title: "Couldn't delete",
                  message: (e as Error).message,
                });
              }
            }}
          >
            Delete project
          </Button>
        </Section>
      </Box>
    </>
  );
}

export function ProjectPage() {
  const { pid = "", section = "" } = useParams();
  const { data, isLoading, error } = useProject(pid);
  const jobs = useJobs();
  const [pairOpen, setPairOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  if (isLoading) return <ListLoading mt="xl" />;
  if (error || !data)
    return (
      <Alert color="red" mt="xl">
        {(error as Error)?.message ?? "Project not found."}
      </Alert>
    );
  const projectJobs: Job[] = (jobs.data?.jobs ?? []).filter((j) => j.projectId === pid);

  return (
    <>
      {section === "notes" ? (
        <LanguageNotesPanel
          project={data.project}
          notes={data.languageNotes}
          job={projectJobs.find((j) => j.type === "language-notes")}
        />
      ) : section === "usage" ? (
        <UsagePanel project={data.project} />
      ) : section === "options" ? (
        <ProjectOptions detail={data} />
      ) : (
        <Overview
          detail={data}
          jobs={projectJobs}
          onAddBook={() => setBookOpen(true)}
          onAddPair={() => setPairOpen(true)}
        />
      )}
      <UploadPairModal pid={pid} opened={pairOpen} onClose={() => setPairOpen(false)} />
      <UploadBookModal pid={pid} opened={bookOpen} onClose={() => setBookOpen(false)} />
    </>
  );
}
