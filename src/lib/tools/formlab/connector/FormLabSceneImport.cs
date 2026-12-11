using System;
using System.Globalization;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace FormLab.Editor
{
    [InitializeOnLoad]
    internal static class SceneImport
    {
        private static readonly string Queue = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Library", "FormLabSceneImport");
        private static readonly int EditorPid = System.Diagnostics.Process.GetCurrentProcess().Id;
        private static double nextCheck;

        static SceneImport()
        {
            if (!Application.isBatchMode && !AssetDatabase.IsAssetImportWorkerProcess())
                EditorApplication.update += CheckQueue;
        }

        private static void CheckQueue()
        {
            if (EditorApplication.timeSinceStartup < nextCheck || EditorApplication.isCompiling || EditorApplication.isUpdating)
                return;
            nextCheck = EditorApplication.timeSinceStartup + 0.5;
            if (!Directory.Exists(Queue))
                return;
            foreach (var file in Directory.GetFiles(Queue, "*.request"))
            {
                if (!Guid.TryParseExact(Path.GetFileNameWithoutExtension(file), "D", out var job))
                    continue;
                ProcessRequest(file, job.ToString("D"));
            }
        }

        private static void ProcessRequest(string file, string job)
        {
            var working = Path.ChangeExtension(file, "working");
            try { File.Move(file, working); }
            catch (IOException) { return; }

            try
            {
                var lines = File.ReadAllLines(working);
                if (lines.Length != 3 || !int.TryParse(lines[0], out var pid) || pid != EditorPid ||
                    !long.TryParse(lines[1], NumberStyles.None, CultureInfo.InvariantCulture, out var expires) ||
                    DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() >= expires ||
                    !MatchesImport(lines[2], job))
                    return;
                WriteResult(working, ImportModel(lines[2]));
            }
            catch (Exception exception)
            {
                Debug.LogWarning("FormLab model import: " + exception.Message);
                WriteResult(working, "editor-error");
            }
            finally { File.Delete(working); }
        }

        private static bool MatchesImport(string path, string job)
        {
            if (path.IndexOfAny(new[] { '\\', ':' }) >= 0)
                return false;
            var parts = path.Split('/');
            return parts.Length == 5 && parts[0] == "Assets" && parts[1] == "FormLab" && parts[2] == "Imported" &&
                parts[3].EndsWith("-" + job.Substring(0, 8), StringComparison.Ordinal) &&
                parts[4] == parts[3] + ".fbx";
        }

        private static string ImportModel(string path)
        {
            var asset = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (asset == null)
            {
                AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
                asset = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            }
            if (asset == null || asset.GetComponentInChildren<Renderer>(true) == null)
                return "unreadable";

            if (EditorApplication.isPlayingOrWillChangePlaymode)
                return "play-mode";
            if (PrefabStageUtility.GetCurrentPrefabStage() != null)
                return "prefab-mode";
            var scene = SceneManager.GetActiveScene();
            if (!scene.IsValid() || !scene.isLoaded)
                return "no-scene";

            var model = PrefabUtility.InstantiatePrefab(asset, scene) as GameObject;
            if (model == null)
                return "editor-error";
            Undo.RegisterCreatedObjectUndo(model, "Place FormLab Model");
            EditorSceneManager.MarkSceneDirty(scene);
            Selection.activeGameObject = model;
            if (Application.isBatchMode)
                return "placed-unframed\n" + scene.name;
            var view = SceneView.lastActiveSceneView ?? EditorWindow.GetWindow<SceneView>();
            if (view == null)
                return "placed-unframed\n" + scene.name;
            view.Focus();
            return (view.FrameSelected() ? "placed" : "placed-unframed") + "\n" + scene.name;
        }

        private static void WriteResult(string working, string status)
        {
            var staging = Path.ChangeExtension(working, "writing");
            File.WriteAllText(staging, status);
            File.Move(staging, Path.ChangeExtension(working, "result"));
        }
    }
}
