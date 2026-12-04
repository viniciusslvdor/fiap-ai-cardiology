# Bias and fairness of the chest X-ray classifier

Notebook: [`notebooks/cxr_fairness.ipynb`](../../notebooks/cxr_fairness.ipynb) · Metrics:
[`results/vision/fairness_metrics.json`](../../results/vision/fairness_metrics.json)

The analysis covers the fine-tuned ResNet50 on the test set (970 images, 717 patients), using the threshold chosen
on validation (0.501).

## 1. Dataset limitations

| Attribute | Group | % of NIH images | % of the subset | Cardiomegaly in NIH | Cardiomegaly in the subset |
|---|---|---|---|---|---|
| Sex | female | 43.5 | 47.6 | 3.0% | 44.5% |
| | male | 56.5 | 52.4 | 2.1% | 35.9% |
| Age | 0–39 | 32.1 | 34.1 | 2.6% | 39.1% |
| | 40–59 | 43.8 | 42.7 | 2.3% | 38.4% |
| | 60+ | 24.1 | 23.2 | 2.6% | 44.3% |
| View | AP | 40.0 | 38.4 | 2.7% | 45.6% |
| | PA | 60.0 | 61.6 | 2.3% | 36.5% |

- **Imbalance.** Cardiomegaly is 2.5% of NIH. The subset raised it to 40% to make training possible, so precision measured on the test set is optimistic. In real screening, with few positives, a large share of the flagged patients would be false alarms.
- **Representativeness.** All the images come from one US hospital, the NIH Clinical Center. There is no race, ethnicity, body-mass or equipment information, so representation by these attributes cannot be checked. The subset keeps the age, sex and view distribution of the full dataset.
- **Different base rates.** Women and AP images have more cardiomegaly. AP X-rays are taken at the bedside, from sicker patients, and the projection magnifies the heart.
- **Labels and data quality.**
  - The labels were extracted from the reports by text mining, with no review by radiologists.
  - The metadata has errors (ages up to 414 years, removed).
  - Many patients have several images.

**Shortcut test.** A model that uses only view, sex and age reached a test ROC-AUC of 0.513 (view only) and 0.543
(all three). The labels cannot be guessed from the metadata, and the CNN (0.915) depends on the image.

## 2. Performance by group

| Group | n | Prevalence | Sensitivity (TPR) [95% CI] | False positive rate | Precision | ROC-AUC [95% CI] |
|---|---|---|---|---|---|---|
| Female | 467 | 40.3% | 0.872 [0.83–0.92] | 0.219 | 0.729 | 0.904 [0.88–0.93] |
| Male | 503 | 33.2% | 0.844 [0.79–0.90] | 0.146 | 0.742 | 0.924 [0.90–0.95] |
| 0–39 years | 325 | 38.8% | 0.921 [0.87–0.97] | 0.156 | 0.789 | 0.939 [0.91–0.96] |
| 40–59 years | 429 | 35.7% | 0.856 [0.80–0.91] | 0.185 | 0.720 | 0.916 [0.89–0.94] |
| 60+ years | 216 | 35.2% | **0.763 [0.66–0.85]** | 0.200 | 0.674 | **0.869 [0.82–0.92]** |
| AP view | 353 | 38.2% | 0.874 [0.81–0.93] | **0.261** | 0.674 | 0.890 [0.86–0.92] |
| PA view | 617 | 35.7% | 0.850 [0.80–0.90] | 0.134 | 0.779 | 0.932 [0.91–0.95] |

The confidence intervals come from 1,000 bootstrap resamples of the test set.

![TPR and FPR by group](../../results/vision/fairness_groups.png)

## 3. Fairness metrics

Largest gap between the groups of each attribute:

| Metric | Sex | Age group | View |
|---|---|---|---|
| Demographic parity difference (share flagged) | 0.104 | 0.054 | 0.107 |
| Disparate impact ratio (1 = equal; < 0.8 = warning) | 0.784 | 0.880 | 0.785 |
| **Equal opportunity difference (TPR)** | 0.028 | **0.157** | 0.024 |
| Equalized odds difference (max of TPR and FPR gaps) | 0.073 | 0.157 | 0.128 |
| Predictive parity difference (precision) | 0.013 | 0.115 | 0.105 |
| ROC-AUC gap | 0.020 | 0.070 | 0.042 |

**Which metric matters.** Demographic parity asks for the same share of positive predictions in every group. That
is not the right goal here, because the true prevalence differs between groups (40% vs 33% between women and men).
The most relevant criterion is **equal opportunity**: a sick patient should have the same chance of being detected
whatever their group. Missing a case (a false negative) delays treatment, while a false alarm leads to an extra
exam.

**Findings.**

- **Age is the main disparity.** Patients aged 60 or more have their cardiomegaly missed almost three times more often than those under 40 (sensitivity 0.763 vs 0.921). Their ROC-AUC is also the lowest (0.869). This is the group with the highest cardiovascular risk, and its X-rays more often have devices, other diseases and worse inspiration.
- **AP images double the false alarms** (FPR 0.261 vs 0.134), because the AP projection enlarges the heart's silhouette. Sensitivity is similar between the views.
- **Sex**: similar sensitivity, with overlapping intervals. Women receive more false alarms (FPR 0.219 vs 0.146), and part of the demographic parity gap reflects their higher prevalence.

## 4. Mitigation tested: threshold per group

As a post-processing step, the threshold of each group was chosen on the **validation set** so that every group
reaches the model's overall sensitivity. The test set was then evaluated with these thresholds:

| Attribute | Thresholds | Equal opportunity diff. (before → after) | Equalized odds diff. (before → after) | Accuracy after |
|---|---|---|---|---|
| Sex | F 0.437 · M 0.541 | 0.028 → 0.056 | 0.073 → 0.104 | 0.831 |
| Age | 0–39 0.526 · 40–59 0.489 · 60+ 0.371 | **0.157 → 0.089** | **0.157 → 0.089** | 0.837 |
| View | AP 0.563 · PA 0.425 | 0.024 → 0.037 | **0.128 → 0.097** | 0.837 |

Overall accuracy before: 0.835.

- **Age.** A lower threshold for patients aged 60+ cut the sensitivity gap almost in half, without losing accuracy.
- **View.** Different thresholds reduced the false alarm gap.
- **Sex.** The gap was already small, so the thresholds fitted on 1,148 validation images added noise instead of removing it. Post-processing only helps where the disparity is larger than the statistical uncertainty.
- **Caution.** Using sex or age at decision time is itself a sensitive choice and must be justified clinically. The view position is a technical attribute and raises fewer concerns.

## 5. Recommendations

1. Report metrics by subgroup, with confidence intervals, whenever the model is evaluated or updated.
2. Increase the representation of older patients and AP images in training (more data or reweighting), and test pre-processing mitigations such as sampling negatives balanced by view.
3. Show the view position next to the result and treat positives on AP images with more caution.
4. Collect the demographic data that is missing today (race/ethnicity, body mass) and validate on data from other hospitals before any clinical use.
5. Keep the model as decision support: every result is reviewed by a physician.
