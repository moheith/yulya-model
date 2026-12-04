using System.Linq;
using UnityEditor;
using UnityEditor.PackageManager;
using UnityEditor.PackageManager.Requests;
using UnityEngine;

namespace YulyaBootstrap
{
    public static class InstallYulyaPackages
    {
        static readonly string[] PackagesToAdd =
        {
            "https://github.com/lilxyzw/lilToon.git?path=Assets/lilToon#2.4.1",
            "https://github.com/vrm-c/UniVRM.git?path=/Packages/UniGLTF#v0.131.4",
            "https://github.com/vrm-c/UniVRM.git?path=/Packages/VRM10#v0.131.4",
        };

        const double TimeoutSeconds = 600;
        static AddAndRemoveRequest _request;
        static double _deadline;

        public static void Install()
        {
            Debug.Log("[InstallYulyaPackages] Adding lilToon 2.4.1 + UniVRM 0.131.4 (UniGLTF + VRM10)...");
            _request = Client.AddAndRemove(packagesToAdd: PackagesToAdd, packagesToRemove: new string[0]);
            _deadline = EditorApplication.timeSinceStartup + TimeoutSeconds;
            EditorApplication.update += Poll;
        }

        static void Poll()
        {
            if (_request == null) return;
            if (!_request.IsCompleted)
            {
                if (EditorApplication.timeSinceStartup > _deadline)
                {
                    EditorApplication.update -= Poll;
                    Debug.LogError("[InstallYulyaPackages] Timed out waiting for UPM.");
                    EditorApplication.Exit(2);
                }
                return;
            }
            EditorApplication.update -= Poll;
            if (_request.Status == StatusCode.Success)
            {
                var names = _request.Result.Select(p => $"{p.name}@{p.version}");
                Debug.Log($"[InstallYulyaPackages] Resolved: {string.Join(", ", names)}");
                EditorApplication.Exit(0);
            }
            else
            {
                Debug.LogError($"[InstallYulyaPackages] Failed: {_request.Error?.message}");
                EditorApplication.Exit(1);
            }
        }
    }
}
