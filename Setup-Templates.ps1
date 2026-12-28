$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot 'public/templates'
if (Test-Path (Join-Path $PSScriptRoot 'T-Wrap.exe')) {
    $target = Join-Path $PSScriptRoot 'resources/app/dist/templates'
}
New-Item -ItemType Directory -Force -Path $target | Out-Null
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
public class WrapMask {
 public static void Build(string source,string output) {
  using(var src=new Bitmap(source))
  using(var dst=new Bitmap(1024,1024)) {
   for(int y=0;y<1024;y++){
    double sy=Math.Max(0,(y+0.5)*src.Height/1024-0.5);
    int row=(int)sy;
    for(int x=0;x<1024;x++){
     Color a=src.GetPixel(x,row), b=src.GetPixel(x,Math.Min(src.Height-1,row+1));
     int u=a.R*a.A/255,v=b.R*b.A/255;
     dst.SetPixel(x,y,Color.FromArgb((int)(u+(v-u)*(sy-row)+0.5),255,255,255));
    }
   }
   dst.Save(output,System.Drawing.Imaging.ImageFormat.Png);
  }
 }
}
"@
$hashes = @{
    'cybertruck' = '02bab88dc29958f0a26d01aea053184da32cd4648862b1bcbb332f831482a658'
    'model3-2024-base' = '661c8b779ec34890ef453fd096975f17fa40075c988faf343898ac2b6136e443'
    'model3-2024-performance' = 'a59d8ec97c42b579c9911ce236678dc2ee7e3a6ad92ae83fa1a04af427157201'
    'model3' = '1ab297c83f904d50f3be188818e33d67fad432cbca60d499717e58bb1192055d'
    'models-2021' = '9a0e7900da5d5be23bcdfd3867c742c4c0a83a6ec024c68f54c23894b12737a3'
    'models-2025-plaid' = '24abdcfe489d5328a8a9f09823dc654553fff2eb2c5224bd0ea3da253e9ee09c'
    'modelx-2021' = 'ce823059d4bf72bde9abfc1478a4e8615dc385013383935cc0ecdf39fc51e66b'
    'modely-2025-base' = 'df7e18b382306d3631be58ec313471bdc02e6183b7d4d1a1e33306fd345f373a'
    'modely-2025-performance' = 'f55baf4fc9f097650c2a15754005e913365efde55695c424fb78f35c57ae8f0b'
    'modely-2025-premium' = '336a738ffa7b11eaa4909fcaacc6d9066b38f9a06feba1fddf9634554f27e3b5'
    'modely-l' = '08d486b115da0b2df988e26e6260704150044dc1b96a319f2c432f79b09c6400'
    'modely' = '145e56ff1d9d3d5d3c3bac4ce1b331387858cb3ee7f17dce7d1de2100bf42a4b'
}
foreach ($id in $hashes.Keys) {
    $file = Join-Path $target "$id.png"
    if (!(Test-Path "$file.part") -or (Get-FileHash "$file.part").Hash -ne $hashes[$id]) {
    Write-Host "Downloading $id"
    try { Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/teslamotors/custom-wraps/86c7d31454caf0f20af6f6af105f577643f13bce/$id/template.png" -OutFile "$file.part" }
    catch {
        $url = "https://api.github.com/repos/teslamotors/custom-wraps/contents/$id/template.png?ref=86c7d31454caf0f20af6f6af105f577643f13bce"
        $response = Invoke-RestMethod -Uri $url -UseBasicParsing
        [IO.File]::WriteAllBytes("$file.part",[Convert]::FromBase64String($response.content))
    }
    }
    if ((Get-FileHash "$file.part").Hash -ne $hashes[$id]) {throw "Invalid template: $id"}
    [WrapMask]::Build("$file.part",$file)
}
Write-Host '12 templates verified.'


