"""python -m unittest discover -s tests"""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "tools"))
import informe
import publicar


class TestHerramientas(unittest.TestCase):
    def test_ya_subido_evita_repetir_un_post_sin_registro(self):
        recientes = [{"id": "9"}, {"id": "8", "caption": "Ep. 5\n\n#basket \n"}]
        self.assertEqual(publicar.ya_subido("Ep. 5\n\n#basket", recientes), "8")
        self.assertIsNone(publicar.ya_subido("Ep. 6", recientes))

    def test_por_tipo_ordena_por_mediana_y_separa_las_lecturas_en_3d(self):
        cal = [{"carpeta": c, "tipo": t, "estilo": e} for c, t, e in
               [("a", "lectura", "3D"), ("b", "lectura", "2D"), ("c", "cobertura", "2D"), ("d", "cobertura", "2D"), ("e", "cobertura", "2D")]]
        pub = {c: {"media_id": f"m{c}"} for c in "abcde"}
        filas = [("ma", {"views": 600, "likes": 9}), ("mb", {"views": 200, "likes": 3}), ("mc", {"views": 100, "likes": 1}),
                 ("md", {"views": 400, "likes": 5}), ("me", {"views": 900, "likes": 7}), ("viejo", {"views": 5000})]
        self.assertEqual(informe.por_tipo(filas, cal, pub), [
            ("Lectura 3D", 1, 600, 9, None), ("Cobertura", 3, 400, 5, None), ("Lectura 2D", 1, 200, 3, None)])

    def test_por_tipo_sin_permiso_de_vistas_ordena_por_me_gusta(self):
        cal = [{"carpeta": "a", "tipo": "jugada"}, {"carpeta": "b", "tipo": "cobertura"}]
        pub = {"a": {"media_id": "1"}, "b": {"media_id": "2"}}
        self.assertEqual([r[0] for r in informe.por_tipo([("1", {"likes": 3}), ("2", {"likes": 15})], cal, pub)], ["Cobertura", "Jugada"])


if __name__ == "__main__":
    unittest.main()
