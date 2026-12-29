import { Box, Button, TextField, Typography } from "@mui/material";
import { TOKEN_GROUPS, toColorInputValue } from "../../../branding/tokenEditor";

/**
 * The colour rows of a palette: a picker and a text field per token, "reset" on an overridden one and the contrast
 * warnings. Used for the instance's colours and for a page's own theme. `overrides` holds values as typed, `effective`
 * what is in force, `source` names where a token that is not overridden comes from.
 */
export default function TokenRows({ advanced, overrides, effective, invalid, warnings, source, disabled, onSet, onReset }) {
  const warningFor = (name) => warnings.filter((w) => w.fg === name || w.bg === name);
  return TOKEN_GROUPS.filter((g) => advanced || g.simple).map((group) => (
    <Box key={group.id} sx={{ mb: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{group.label}</Typography>
      {group.tokens.map((name) => {
        const isOverridden = name in overrides;
        const shown = isOverridden ? overrides[name] : effective[name];
        const bad = invalid.includes(name);
        return (
          <Box key={name} sx={{ mb: 1 }} data-testid={`token-row-${name}`}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <input
                type="color"
                aria-label={`${name} picker`}
                value={toColorInputValue(shown)}
                onChange={(e) => onSet(name, e.target.value)}
                disabled={disabled}
                style={{ width: 36, height: 32, padding: 0, border: "none", background: "none" }}
              />
              <TextField
                size="small"
                label={name}
                value={shown ?? ""}
                onChange={(e) => onSet(name, e.target.value)}
                disabled={disabled}
                error={bad}
                helperText={bad ? "Enter a hex colour such as #f5b60a." : isOverridden ? "Overridden" : `From ${source}`}
                InputLabelProps={{ shrink: true }}
                autoComplete="off"
                sx={{ maxWidth: 220 }}
              />
              {isOverridden && (
                <Button size="small" onClick={() => onReset(name)} disabled={disabled} aria-label={`Reset ${name} to preset`}>
                  Reset to preset
                </Button>
              )}
            </Box>
            {warningFor(name).map((w) => (
              <Typography key={`${w.fg}|${w.bg}`} variant="body2" role="status" sx={{ color: "var(--c-warning)", mt: 0.5 }}>
                Low contrast: {w.fg} on {w.bg} is {w.ratio.toFixed(2)}:1 (aim for at least 4.5:1).
              </Typography>
            ))}
          </Box>
        );
      })}
    </Box>
  ));
}
