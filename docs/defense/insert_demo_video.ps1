# Puts the demo video in place of the empty frame on the "See it working" slide (embedded, plays on click).
# Usage: powershell -File insert_demo_video.ps1 "<deck.pptx>" "<video.mp4>"
param([string]$Deck, [string]$Video)
$pp = New-Object -ComObject PowerPoint.Application
$d = $pp.Presentations.Open($Deck, $false, $false, $false)
$slide = $null
foreach ($s in $d.Slides) { foreach ($sh in $s.Shapes) { if ($sh.HasTextFrame -and $sh.TextFrame.TextRange.Text -eq "See it working") { $slide = $s } } }
if (-not $slide) { Write-Output "no demo slide"; $d.Close(); exit 1 }
$ph = $null
foreach ($sh in $slide.Shapes) { if ($sh.Name -eq "VIDEO_PLACEHOLDER" -or $sh.Name -eq "DEMO_VIDEO") { $ph = $sh } }
$L = $ph.Left; $T = $ph.Top; $W = $ph.Width; $H = $ph.Height
# remove the old frame / old video and its "insert here" label and play icon (they sit inside the frame)
$gone = @()
foreach ($sh in $slide.Shapes) {
  $inside = ($sh.Left -ge $L - 1) -and ($sh.Top -ge $T - 1) -and ($sh.Left + $sh.Width -le $L + $W + 1) -and ($sh.Top + $sh.Height -le $T + $H + 1)
  if ($inside) { $gone += $sh.Name }
}
foreach ($n in $gone) { $slide.Shapes.Item($n).Delete() }
$v = $slide.Shapes.AddMediaObject2($Video, $false, $true, $L, $T, $W, $H)
$v.Name = "DEMO_VIDEO"
foreach ($sh in $slide.Shapes) {
  if ($sh.HasTextFrame -and $sh.TextFrame.TextRange.Text -like "Ministry*Teacher*") { $sh.TextFrame.TextRange.Text = "Ministry → Directorate → Principal → Supervisor → Teacher" }
}
$d.Save()
Write-Output ("{0}: removed {1}, video added" -f [IO.Path]::GetFileName($Deck), ($gone -join ", "))
$d.Close()
