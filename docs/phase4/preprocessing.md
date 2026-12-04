# Chest X-ray preprocessing pipeline

Notebook: [`notebooks/cxr_preprocessing.ipynb`](../../notebooks/cxr_preprocessing.ipynb) (runs on Google Colab)

## Dataset and task

**NIH ChestX-ray14**: 112,120 frontal chest X-rays of 30,805 patients from the NIH Clinical Center, with 14 findings
extracted from the radiology reports, plus age, sex and view position.

The task chosen is **cardiomegaly** (enlarged heart) versus **no finding**. It is the cardiology finding of the
dataset, and it is visible in the global shape of the heart, which suits a 224 px input. Cardiomegaly is rare in the
dataset (2,776 images, 2.5%), so a subset was built instead of using all 112k images:

- **positives:** all 2,776 cardiomegaly images, alone or with other findings (1,566 patients);
- **negatives:** 4,164 images labeled *no finding* (1.5 per positive), sampled at random with a fixed seed.

The 1.5:1 ratio keeps enough healthy examples while limiting the imbalance the network has to handle. The rest of
the imbalance is compensated in the loss function (positive class weight 1.48).

## Pipeline

```mermaid
flowchart LR
    A[Metadata CSV<br/>112,120 rows] --> B[Cleaning]
    B --> C[Subset<br/>6,940 images]
    C --> D[Patient-level split]
    D --> E[Stream NIH tar.gz<br/>extract selected PNGs]
    E --> F[Grayscale 8-bit<br/>1024 → 256 px]
    F --> G[Manifest + normalization<br/>+ augmentation]
```

1. **Cleaning.** 16 images with impossible ages (up to 414 years) were removed. Labels, age, sex, view position and patient ID were kept.
2. **Patient-level split (70/15/15).** All images of a patient go to the same set, because follow-up exams of the same person are very similar. Splitting by image would leak information and inflate the test results. The split is stratified by label, with seed 42.

   | Split | Images | Patients | Cardiomegaly |
   |---|---|---|---|
   | Train | 4,822 | 3,342 | 1,942 (40.3%) |
   | Validation | 1,148 | 716 | 479 (41.7%) |
   | Test | 970 | 717 | 355 (36.6%) |

3. **Download.** The images come from the official NIH distribution: 12 `.tar.gz` files of about 42 GB in total. Each file is read as a stream, 6 at a time, and only the 6,940 selected images are decoded. Nothing else is written to disk, which also fits the disk limit of Colab. It took about 10 minutes.
4. **Format conversion.** The original PNGs are 1024×1024 and some are RGBA. Every image is converted to 8-bit grayscale (`L` mode), because color carries no information in an X-ray.
5. **Resizing.** The images go from 1024 to 256 px with a Lanczos filter, which avoids aliasing when reducing four times. Each image drops from about 450 KB to about 30 KB: 209 MB for the whole subset. The networks receive 224 px. The extra margin at 256 px is used by the random zoom and shift of the augmentation.
6. **Normalization.**
   - CNN trained from scratch: pixels are scaled to 0–1 and standardized with the training-set mean and standard deviation (0.4987 and 0.2503). Validation and test reuse the same values, so no information from them is used.
   - Pretrained ResNet50: the grayscale image is repeated in 3 channels and normalized with the ImageNet statistics, because that is what its weights expect.
7. **Data augmentation (training only).** Rotation of ±7°, zoom of 0.9–1.1, shift of ±5%, and brightness and contrast changes, all applied on the GPU. These variations imitate differences in patient positioning and exposure. **Horizontal flipping is not used**: the heart is on the left side of the chest, and a flipped image would look like dextrocardia.
8. **Output.**
   - `data/processed/cxr_manifest.csv`: one row per image, with split, label, patient, age, sex and view.
   - `data/processed/cxr_preprocessing.json`: sizes, normalization and augmentation settings.

   Both are read by the training notebook and by the API, so all of them use the same values.

## Checks

- After conversion, every image is 256×256 and in grayscale mode.
- No patient appears in more than one split (checked with an `assert`).
- The notebook shows a before/after example with pixel histograms, a grid of images of each class, and the effect of the augmentation.

## Limitations

- The positives have more AP images (43.7% against 34.9% in the negatives). AP X-rays are taken at the bedside and enlarge the heart's silhouette, so the view position is a possible shortcut. This is analysed in the fairness notebook.
- The labels were extracted automatically from report text and are not reviewed by radiologists.
- Images without a finding are only a sample. Patients with other diseases, who are not *no finding*, are absent from the negatives, so the task is easier than real screening.
