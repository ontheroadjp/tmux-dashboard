"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Link,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import BookmarkIcon from "@mui/icons-material/Bookmark";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import FolderIcon from "@mui/icons-material/Folder";
import { fetchDirectories, type DirectoryListing } from "../../../lib/api";
import {
  hasDirectoryBookmark,
  loadDirectoryBookmarks,
  removeDirectoryBookmark,
  saveDirectoryBookmarks,
  toggleDirectoryBookmark,
} from "../../../lib/directory-bookmarks";

type DirectoryPickerDialogProps = {
  open: boolean;
  initialPath: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (path: string) => Promise<void> | void;
  onUnauthorized: () => void;
};

type BreadcrumbSegment = {
  label: string;
  path: string;
};

type PickerTab = "directory" | "bookmarks";

function buildBreadcrumbs(dirPath: string): BreadcrumbSegment[] {
  const segments: BreadcrumbSegment[] = [{ label: "/", path: "/" }];
  if (!dirPath || dirPath === "/") {
    return segments;
  }

  const parts = dirPath.split("/").filter((part) => part.length > 0);
  let accumulated = "";
  for (const part of parts) {
    accumulated += `/${part}`;
    segments.push({ label: part, path: accumulated });
  }
  return segments;
}

export function DirectoryPickerDialog({
  open,
  initialPath,
  busy,
  onClose,
  onConfirm,
  onUnauthorized,
}: DirectoryPickerDialogProps) {
  const [activeTab, setActiveTab] = useState<PickerTab>("directory");
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [storageError, setStorageError] = useState("");
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestSeqRef = useRef(0);
  const onCloseRef = useRef(onClose);
  const onUnauthorizedRef = useRef(onUnauthorized);
  const initialPathRef = useRef(initialPath);

  onCloseRef.current = onClose;
  onUnauthorizedRef.current = onUnauthorized;
  initialPathRef.current = initialPath;

  const loadDirectory = useCallback(
    async (targetPath: string, nextIncludeHidden: boolean) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setError("");
      try {
        const result = await fetchDirectories(targetPath, {
          includeHidden: nextIncludeHidden,
        });
        if (seq !== requestSeqRef.current) {
          return;
        }
        setListing(result);
      } catch (e) {
        if (seq !== requestSeqRef.current) {
          return;
        }
        const message = e instanceof Error ? e.message : "failed to load directories";
        if (message === "unauthorized") {
          onUnauthorizedRef.current();
          onCloseRef.current();
          return;
        }
        setError(message);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!open) {
      requestSeqRef.current += 1;
      return;
    }

    setActiveTab("directory");
    setBookmarks(loadDirectoryBookmarks());
    setStorageError("");
    setIncludeHidden(false);
    setListing(null);
    setError("");
    void loadDirectory(initialPathRef.current, false);

    return () => {
      requestSeqRef.current += 1;
    };
  }, [open, loadDirectory]);

  function handleClose() {
    if (busy) {
      return;
    }
    onClose();
  }

  function handleToggleHidden(checked: boolean) {
    setIncludeHidden(checked);
    const targetPath = listing?.path ?? initialPath;
    void loadDirectory(targetPath, checked);
  }

  function handleNavigateParent() {
    if (!listing || listing.parent === null || loading) {
      return;
    }
    void loadDirectory(listing.parent, includeHidden);
  }

  function handleNavigatePath(targetPath: string) {
    if (loading) {
      return;
    }
    void loadDirectory(targetPath, includeHidden);
  }

  function persistBookmarks(nextBookmarks: string[]) {
    setBookmarks(nextBookmarks);
    const saved = saveDirectoryBookmarks(nextBookmarks);
    setStorageError(
      saved
        ? ""
        : "Failed to save bookmarks to browser storage. Changes will be lost when this page closes."
    );
  }

  function handleToggleCurrentBookmark() {
    if (!listing || loading || busy) {
      return;
    }
    persistBookmarks(toggleDirectoryBookmark(bookmarks, listing.path));
  }

  function handleSelectBookmark(bookmarkPath: string) {
    if (busy) {
      return;
    }
    setActiveTab("directory");
    void loadDirectory(bookmarkPath, includeHidden);
  }

  function handleRemoveBookmark(bookmarkPath: string) {
    if (busy) {
      return;
    }
    persistBookmarks(removeDirectoryBookmark(bookmarks, bookmarkPath));
  }

  async function handleConfirm() {
    if (!listing || loading || busy) {
      return;
    }
    await onConfirm(listing.path);
  }

  const currentPath = listing?.path ?? initialPath;
  const breadcrumbs = currentPath ? buildBreadcrumbs(currentPath) : [];
  const isCurrentBookmarked = listing ? hasDirectoryBookmark(bookmarks, listing.path) : false;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="directory-picker-dialog-title"
      slotProps={{
        paper: {
          id: "directory-picker-dialog",
        },
      }}
    >
      <DialogTitle
        id="directory-picker-dialog-title"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          py: 1.5,
          px: 2,
        }}
      >
        <Typography component="span" variant="h6" sx={{ fontSize: "1.05rem" }}>
          Change Directory
        </Typography>
        <IconButton
          aria-label="Close directory picker"
          onClick={handleClose}
          disabled={busy}
          size="small"
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <Tabs
        value={activeTab}
        onChange={(_, value: PickerTab) => setActiveTab(value)}
        variant="fullWidth"
        sx={{ borderBottom: 1, borderColor: "divider", minHeight: 42 }}
      >
        <Tab value="directory" label="Directory List" sx={{ minHeight: 42 }} />
        <Tab value="bookmarks" label="Bookmarks" sx={{ minHeight: 42 }} />
      </Tabs>

      {activeTab === "directory" ? (
        <Box sx={{ px: 2, pt: 1.5, pb: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <IconButton
              size="small"
              aria-label="Parent directory"
              onClick={handleNavigateParent}
              disabled={loading || busy || !listing || listing.parent === null}
            >
              <ArrowUpwardIcon fontSize="small" />
            </IconButton>
            <Box sx={{ minWidth: 0, flex: 1, overflowX: "auto" }}>
              <Breadcrumbs aria-label="Directory path" sx={{ fontFamily: "monospace", fontSize: "0.85rem" }}>
                {breadcrumbs.map((segment, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  if (isLast) {
                    return (
                      <Typography
                        key={segment.path}
                        color="text.primary"
                        aria-current="page"
                        sx={{ fontFamily: "monospace", fontSize: "0.85rem", fontWeight: 600 }}
                      >
                        {segment.label}
                      </Typography>
                    );
                  }
                  return (
                    <Link
                      key={segment.path}
                      component="button"
                      type="button"
                      underline="hover"
                      color="inherit"
                      disabled={loading || busy}
                      onClick={() => handleNavigatePath(segment.path)}
                      sx={{ fontFamily: "monospace", fontSize: "0.85rem" }}
                    >
                      {segment.label}
                    </Link>
                  );
                })}
              </Breadcrumbs>
            </Box>
            <IconButton
              size="small"
              aria-label={isCurrentBookmarked ? "Remove bookmark" : "Bookmark current directory"}
              aria-pressed={isCurrentBookmarked}
              color={isCurrentBookmarked ? "primary" : "default"}
              onClick={handleToggleCurrentBookmark}
              disabled={loading || busy || !listing}
            >
              {isCurrentBookmarked ? (
                <BookmarkIcon fontSize="small" />
              ) : (
                <BookmarkBorderIcon fontSize="small" />
              )}
            </IconButton>
          </Stack>

          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={includeHidden}
                disabled={loading || busy}
                onChange={(e) => handleToggleHidden(e.target.checked)}
              />
            }
            label="Show hidden directories"
            sx={{ ml: -0.5 }}
          />
        </Box>
      ) : null}

      <DialogContent dividers sx={{ minHeight: 220, maxHeight: "50vh", p: 1.5 }}>
        {storageError ? (
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            {storageError}
          </Alert>
        ) : null}

        {activeTab === "directory" ? (
          <>
            {error ? (
              <Alert severity="error" sx={{ mb: 1.5 }}>
                {error}
              </Alert>
            ) : null}

            {loading ? (
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                justifyContent="center"
                sx={{ py: 4 }}
              >
                <CircularProgress size={20} />
                <Typography variant="body2" color="text.secondary">
                  Loading directories...
                </Typography>
              </Stack>
            ) : listing ? (
              listing.directories.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
                  No subdirectories
                </Typography>
              ) : (
                <List dense disablePadding aria-label="Subdirectories">
                  {listing.directories.map((entry) => (
                    <ListItemButton
                      key={entry.path}
                      disabled={busy}
                      onClick={() => handleNavigatePath(entry.path)}
                      sx={{ borderRadius: 1 }}
                    >
                      <ListItemIcon sx={{ minWidth: 34 }}>
                        <FolderIcon fontSize="small" color="action" />
                      </ListItemIcon>
                      <ListItemText
                        primary={entry.name}
                        slotProps={{
                          primary: {
                            sx: { fontFamily: "monospace", fontSize: "0.9rem" },
                            noWrap: true,
                          },
                        }}
                      />
                    </ListItemButton>
                  ))}
                </List>
              )
            ) : null}
          </>
        ) : bookmarks.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
            No bookmarked directories
          </Typography>
        ) : (
          <List dense disablePadding aria-label="Bookmarked directories">
            {bookmarks.map((bookmarkPath) => (
              <ListItem
                key={bookmarkPath}
                disablePadding
                secondaryAction={
                  <IconButton
                    edge="end"
                    size="small"
                    aria-label={`Remove bookmark ${bookmarkPath}`}
                    disabled={busy}
                    onClick={() => handleRemoveBookmark(bookmarkPath)}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                }
              >
                <ListItemButton
                  disabled={busy}
                  onClick={() => handleSelectBookmark(bookmarkPath)}
                  sx={{ borderRadius: 1, pr: 6 }}
                >
                  <ListItemIcon sx={{ minWidth: 34 }}>
                    <BookmarkIcon fontSize="small" color="primary" />
                  </ListItemIcon>
                  <ListItemText
                    primary={bookmarkPath}
                    slotProps={{
                      primary: {
                        sx: { fontFamily: "monospace", fontSize: "0.9rem" },
                        noWrap: true,
                        title: bookmarkPath,
                      },
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2, py: 1.5, justifyContent: "space-between", gap: 1 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ fontFamily: "monospace", minWidth: 0, flex: 1 }}
          title={currentPath}
        >
          {currentPath}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Button onClick={handleClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleConfirm()}
            disabled={busy || loading || !listing}
          >
            Confirm
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
