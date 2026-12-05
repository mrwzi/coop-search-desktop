Option Explicit
Dim shell, files, launcher
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
launcher = files.BuildPath(files.BuildPath(files.GetParentFolderName(WScript.ScriptFullName), "App"), "Start Co-op Search.cmd")
If Not files.FileExists(launcher) Then launcher = files.BuildPath(files.GetParentFolderName(WScript.ScriptFullName), "start-windows.cmd")
shell.Run """" & launcher & """", 7, False
