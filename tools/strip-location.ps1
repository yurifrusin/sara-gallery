# Blanks the GPS position inside a JPEG without touching the picture itself.
# Returns $true if there was something to remove.
function Remove-PhotoLocation([string]$Path) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    $latin = [Text.Encoding]::GetEncoding(28591) # one character per byte, so positions match
    $text = $latin.GetString($bytes)
    $sizes = 0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8
    $changed = $false

    # Camera details (Exif), including those of any preview stored inside the file.
    $at = -1
    while (($at = $text.IndexOf("Exif`0`0", $at + 1, [StringComparison]::Ordinal)) -ge 0) {
        $base = $at + 6
        if ($base + 8 -gt $bytes.Length) { break }
        $order = $text.Substring($base, 2)
        if ($order -ne 'II' -and $order -ne 'MM') { continue }
        $read = {
            param($pos, $count)
            if ($pos -lt 0 -or $pos + $count -gt $bytes.Length) { throw 'outside the file' }
            [long]$n = 0
            for ($i = 0; $i -lt $count; $i++) {
                $b = if ($order -eq 'II') { $bytes[$pos + $count - 1 - $i] } else { $bytes[$pos + $i] }
                $n = $n * 256 + $b
            }
            $n
        }
        try {
            $ifd = $base + (& $read ($base + 4) 4)
            $entries = & $read $ifd 2
            for ($e = 0; $e -lt $entries; $e++) {
                $entry = $ifd + 2 + 12 * $e
                if ((& $read $entry 2) -ne 0x8825) { continue }
                $gps = $base + (& $read ($entry + 8) 4)
                $n = & $read $gps 2
                for ($g = 0; $g -lt $n; $g++) {
                    $item = $gps + 2 + 12 * $g
                    $type = & $read ($item + 2) 2
                    $length = (& $read ($item + 4) 4) * $(if ($type -lt $sizes.Count) { $sizes[$type] } else { 1 })
                    if ($length -gt 4) {
                        $data = $base + (& $read ($item + 8) 4)
                        if ($data + $length -le $bytes.Length) { [Array]::Clear($bytes, $data, $length) }
                    }
                    [Array]::Clear($bytes, $item, 12)
                }
                if ($n -gt 0) { [Array]::Clear($bytes, $gps, 2); $changed = $true }
            }
        } catch { } # not real camera details, only bytes that look alike
    }

    # The same position written as text (XMP).
    foreach ($m in [regex]::Matches($text, 'exif:GPS\w+(?:="([^"<]{1,200})"|>([^<]{1,200})<)')) {
        $value = if ($m.Groups[1].Success) { $m.Groups[1] } else { $m.Groups[2] }
        if ($value.Value.Trim()) {
            for ($i = 0; $i -lt $value.Length; $i++) { $bytes[$value.Index + $i] = 32 }
            $changed = $true
        }
    }
    if ($changed) { [IO.File]::WriteAllBytes($Path, $bytes) }
    $changed
}
