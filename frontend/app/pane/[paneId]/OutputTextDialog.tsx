import { Box, Dialog, DialogTitle, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

type OutputTextDialogProps = {
  text: string;
  onClose: () => void;
};

// Module-level, so polling re-renders do not run it again and move the reader back to the end.
function scrollToEnd(element: HTMLTextAreaElement | null) {
  if (element) element.scrollTop = element.scrollHeight;
}

/**
 * Shows a snapshot of the pane output in a native text field. On iOS a long press does not start a
 * selection in the live output, and polling would replace the selected nodes there anyway (#133).
 */
export function OutputTextDialog({ text, onClose }: OutputTextDialogProps) {
  return (
    <Dialog open fullScreen onClose={onClose} aria-labelledby="output-text-dialog-title">
      <DialogTitle
        id="output-text-dialog-title"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", py: 1, px: 2, fontSize: "1.05rem" }}
      >
        テキスト選択
        <IconButton aria-label="Close output text" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <Box
        component="textarea"
        ref={scrollToEnd}
        aria-label="Output text"
        readOnly
        value={text}
        spellCheck={false}
        sx={{
          flex: 1,
          minHeight: 0,
          p: 1.5,
          pb: "calc(12px + env(safe-area-inset-bottom))",
          border: 0,
          borderTop: "1px solid",
          borderColor: "divider",
          borderRadius: 0,
          resize: "none",
          fontFamily: "monospace",
          // iOS zooms the page when a focused field uses a smaller font.
          fontSize: 16,
        }}
      />
    </Dialog>
  );
}
