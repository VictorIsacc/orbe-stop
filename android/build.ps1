param(
    [string]$Sdk = $env:ANDROID_SDK_ROOT,
    [string]$Java = $env:JAVA_HOME,
    [int]$Platform = 35,
    [string]$BuildToolsVersion = '35.0.0'
)
$ErrorActionPreference = 'Stop'
if (-not $Sdk -or -not $Java) { throw 'Indica -Sdk y -Java o configura ANDROID_SDK_ROOT y JAVA_HOME.' }
$sdkPath = (Resolve-Path -LiteralPath $Sdk).Path
$javaPath = (Resolve-Path -LiteralPath $Java).Path
$androidJar = Join-Path $sdkPath "platforms\android-$Platform\android.jar"
$buildTools = Join-Path $sdkPath "build-tools\$BuildToolsVersion"
if (-not (Test-Path -LiteralPath $androidJar) -or -not (Test-Path -LiteralPath $buildTools)) {
    throw "Instala Android SDK Platform $Platform y Android SDK Build-Tools $BuildToolsVersion."
}
$env:JAVA_HOME = $javaPath
$root = Split-Path $PSScriptRoot
$building = Join-Path $PSScriptRoot ('build\' + [Guid]::NewGuid().ToString('N'))
$classes = Join-Path $building 'classes'
$dex = Join-Path $building 'dex'
$assets = Join-Path $building 'assets'
$resources = Join-Path $building 'res'
$signing = Join-Path $PSScriptRoot '.signing'
$dist = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force $classes,$dex,$assets,$resources,$signing,$dist | Out-Null
function Run-Tool {
    $file = $args[0]
    $arguments = $args[1..($args.Length - 1)]
    & $file @arguments
    if ($LASTEXITCODE -ne 0) { throw "Falló $file (código $LASTEXITCODE)." }
}
$guide = Join-Path $assets 'guide'
$icons = Join-Path $resources 'drawable-nodpi'
$raw = Join-Path $resources 'raw'
$generated = Join-Path $building 'generated'
New-Item -ItemType Directory -Force $guide,$icons,$raw,$generated | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'public') -Destination (Join-Path $assets 'game') -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'engine') -Destination (Join-Path $assets 'engine') -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Guia.md') -Destination (Join-Path $guide 'Guia.md')
Copy-Item -LiteralPath (Join-Path $root 'public\assets\icon-192.png') -Destination (Join-Path $icons 'stop_icon.png')
Copy-Item -LiteralPath (Join-Path $root 'public\assets\orbe-seal.webp') -Destination (Join-Path $icons 'orbe_seal.webp')
Run-Tool (Get-Command node).Source (Join-Path $PSScriptRoot 'render-guide.mjs') (Join-Path $guide 'Guia.html')
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($assets, (Join-Path $raw 'stop_payload.zip'))
$compiled = Join-Path $building 'res.zip'
$unsigned = Join-Path $building 'unsigned.apk'
$aligned = Join-Path $building 'aligned.apk'
Run-Tool (Join-Path $buildTools 'aapt2.exe') compile --dir $resources -o $compiled
$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
Run-Tool (Join-Path $buildTools 'aapt2.exe') link -o $unsigned -I $androidJar --manifest $manifest --java $generated -0 zip $compiled

$javaFiles = Get-ChildItem (Join-Path $PSScriptRoot 'src'),$generated -Filter '*.java' -Recurse | ForEach-Object FullName
Run-Tool (Join-Path $javaPath 'bin\javac.exe') --release 8 -encoding UTF-8 -classpath $androidJar -d $classes @javaFiles
$classJar = Join-Path $building 'classes.jar'
Run-Tool (Join-Path $javaPath 'bin\jar.exe') cf $classJar -C $classes .
Run-Tool (Join-Path $buildTools 'd8.bat') --release --min-api 26 --lib $androidJar --output $dex $classJar
Push-Location $dex
try { Run-Tool (Join-Path $buildTools 'aapt.exe') add $unsigned classes.dex }
finally { Pop-Location }
Run-Tool (Join-Path $buildTools 'zipalign.exe') -f 4 $unsigned $aligned

$key = Join-Path $signing 'stop-release.p12'
$password = Join-Path $signing 'stop-release.pass'
$androidNamespace = 'http://schemas.android.com/apk/res/android'
$versionName = ([xml](Get-Content -Raw -LiteralPath $manifest)).DocumentElement.GetAttribute('versionName', $androidNamespace)
$output = Join-Path $dist "STOP-Android-v$versionName.apk"
if (-not (Test-Path -LiteralPath $key)) {
    if (Get-ChildItem $dist -Filter 'STOP-Android-*.apk') { throw 'Falta la clave de firma. Restaura la copia antes de seguir.' }
    if (-not (Test-Path -LiteralPath $password)) {
        $bytes = [byte[]]::new(32)
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $random.GetBytes($bytes) } finally { $random.Dispose() }
        [IO.File]::WriteAllText($password, [Convert]::ToBase64String($bytes), [Text.UTF8Encoding]::new($false))
    }
    Run-Tool (Join-Path $javaPath 'bin\keytool.exe') -genkeypair -keystore $key -storetype PKCS12 '-storepass:file' $password -alias orbe-stop -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=STOP,O=Orbe Technology'
}
if (-not (Test-Path -LiteralPath $password)) { throw 'Falta la contraseña de la clave de firma. Restaura la copia.' }
Run-Tool (Join-Path $buildTools 'apksigner.bat') sign --ks $key --ks-key-alias orbe-stop --ks-pass ("file:" + $password) --out $output $aligned
Run-Tool (Join-Path $buildTools 'apksigner.bat') verify --verbose --print-certs $output
Run-Tool (Join-Path $buildTools 'zipalign.exe') -c 4 $output
Write-Output $output
