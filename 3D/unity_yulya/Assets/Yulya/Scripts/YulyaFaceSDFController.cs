using UnityEngine;

namespace YulyaShowcase
{
    /// <summary>
    /// Feeds live world-space Head.forward and Head.right into Yulya's 16-bit Face-SDF shader every frame
    /// so rotating the sun or turning Yulya's head keeps anime facial cel lighting razor-crisp.
    /// </summary>
    [ExecuteAlways]
    public class YulyaFaceSDFController : MonoBehaviour
    {
        public Transform headBone;
        public Material faceMaterial;

        private static readonly int HeadForwardId = Shader.PropertyToID("_HeadForward");
        private static readonly int HeadRightId = Shader.PropertyToID("_HeadRight");

        void LateUpdate()
        {
            if (headBone == null)
            {
                var anim = GetComponentInChildren<Animator>();
                if (anim != null && anim.isHuman)
                    headBone = anim.GetBoneTransform(HumanBodyBones.Head);
            }
            if (faceMaterial == null)
            {
                foreach (var r in GetComponentsInChildren<Renderer>(true))
                {
                    foreach (var m in r.sharedMaterials)
                    {
                        if (m != null && m.shader != null && m.shader.name == "Yulya/URP/FaceSDF")
                        {
                            faceMaterial = m;
                            break;
                        }
                    }
                    if (faceMaterial != null) break;
                }
            }
            if (headBone != null && faceMaterial != null)
            {
                // VRM 1.0 head faces +Z, right is +X (in Unity left-handed coords, Head.forward = +Z, Head.right = +X)
                faceMaterial.SetVector(HeadForwardId, headBone.forward);
                faceMaterial.SetVector(HeadRightId, headBone.right);
            }
        }
    }
}
