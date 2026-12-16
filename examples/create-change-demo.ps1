# Create a source-only repository. No Spring or Gradle code is executed.
$ErrorActionPreference='Stop'
$repo=Join-Path $PSScriptRoot '..\backend\data\phase-iii-commerce'
if(Test-Path $repo){throw 'Demo already exists. Use the existing history.'}
$null=New-Item -ItemType Directory -Path $repo
$repo=(Resolve-Path $repo).Path
function Save-DemoRevision([string]$Message) {
    git -C $repo add -- .
    if($LASTEXITCODE){throw 'Cannot stage the demo files'}
    git -C $repo -c user.name=ImpactGraph -c user.email=demo@example.invalid -c commit.gpgsign=false -c core.hooksPath=unused commit -m $Message
    if($LASTEXITCODE){throw 'Cannot commit the demo files'}
}
$source=(Resolve-Path (Join-Path $PSScriptRoot 'commerce')).Path
Get-ChildItem $source -Recurse -File | Where-Object { $_.Extension -in '.java','.properties','.yml','.gradle' -and $_.FullName -notmatch '\\\.gradle\\' } | ForEach-Object {
    $dest=Join-Path $repo $_.FullName.Substring($source.Length+1)
    $null=New-Item -ItemType Directory -Force -Path (Split-Path $dest)
    Copy-Item -LiteralPath $_.FullName -Destination $dest
}
git init -b main $repo
if($LASTEXITCODE){throw 'Cannot initialize demo'}
$payment=Join-Path $repo 'payments\src\main\java\payments\Application.java'
$inventory=Join-Path $repo 'inventory\src\main\java\inventory\Application.java'
$store=Join-Path (Split-Path $payment) 'Store.java'
[IO.File]::WriteAllText($store,'package payments; class Store { String load(int id){return "item";} }')
Save-DemoRevision 'Commerce baseline'
[IO.File]::WriteAllText($payment,[IO.File]::ReadAllText($payment).Replace('return request;','return request.trim();'))
Save-DemoRevision 'Adjust payment calculation'
[IO.File]::AppendAllText($payment,[Environment]::NewLine+'// Only formatting and comments'+[Environment]::NewLine)
Save-DemoRevision 'Document payment source'
[IO.File]::WriteAllText($payment,[IO.File]::ReadAllText($payment).Replace('Billing billing;', 'Store store; Billing billing;').Replace('@PostMapping("/charge")','@PutMapping("/charge")'))
[IO.File]::WriteAllText($store,[IO.File]::ReadAllText($store).Replace('int id','long id').Replace('"item"','"order"'))
Save-DemoRevision 'Change contract and repository signature'
[IO.File]::WriteAllText($payment,[IO.File]::ReadAllText($payment).Replace('Store store; ','').Replace('@PutMapping("/charge")',''))
Rename-Item -LiteralPath $store -NewName 'Storage.java'
Save-DemoRevision 'Withdraw endpoint and move file'
[IO.File]::WriteAllText($inventory,[IO.File]::ReadAllText($inventory).Replace('return "";','return "stock";'))
Save-DemoRevision 'Inventory only'
Write-Output $repo
