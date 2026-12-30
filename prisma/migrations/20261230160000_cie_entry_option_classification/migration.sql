-- CIE Entry Option first phase: official component titles, derived routes, EO review.

ALTER TABLE `CieSyllabusOption`
  ADD COLUMN `asLevelOnly` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `derivedRoute` ENUM('AS_ONLY', 'LINEAR', 'STAGED', 'BEST_OF_BOTH', 'OTHER', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN `reviewStatus` ENUM('AUTO', 'NEEDS_REVIEW', 'EO_CONFIRMED') NOT NULL DEFAULT 'NEEDS_REVIEW',
  ADD COLUMN `classificationRuleVersion` VARCHAR(191) NULL,
  ADD COLUMN `classificationSource` VARCHAR(191) NULL,
  ADD COLUMN `classificationSourceVersion` VARCHAR(191) NULL,
  ADD COLUMN `classificationSourceKind` ENUM('OFFICIAL_SERIES', 'REFERENCE', 'FALLBACK_OTHER_SERIES', 'SCHOOL_CUSTOM') NULL,
  ADD COLUMN `officialComponentSnapshot` JSON NULL,
  ADD COLUMN `allowedPreviousSeries` JSON NULL,
  ADD COLUMN `reviewReasons` JSON NULL,
  ADD COLUMN `eoConfirmedAt` DATETIME(3) NULL,
  ADD COLUMN `eoConfirmedByUserId` VARCHAR(191) NULL;

CREATE INDEX `CieSyllabusOption_reviewStatus_idx` ON `CieSyllabusOption`(`reviewStatus`);
CREATE INDEX `CieSyllabusOption_eoConfirmedByUserId_idx` ON `CieSyllabusOption`(`eoConfirmedByUserId`);

ALTER TABLE `CieSyllabusOption`
  ADD CONSTRAINT `CieSyllabusOption_eoConfirmedByUserId_fkey`
  FOREIGN KEY (`eoConfirmedByUserId`) REFERENCES `User`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `CieSyllabusComponent` (
    `id` VARCHAR(191) NOT NULL,
    `examBoardId` VARCHAR(191) NOT NULL,
    `examSeriesId` VARCHAR(191) NOT NULL,
    `syllabusCode` VARCHAR(191) NOT NULL,
    `syllabusTitle` VARCHAR(191) NULL,
    `componentCode` VARCHAR(191) NOT NULL,
    `officialTitle` VARCHAR(191) NULL,
    `officialDuration` VARCHAR(191) NULL,
    `officialWeighting` VARCHAR(191) NULL,
    `derivedKind` VARCHAR(191) NULL,
    `allowedPreviousSeries` JSON NULL,
    `sourceKind` ENUM('OFFICIAL_SERIES', 'REFERENCE', 'FALLBACK_OTHER_SERIES', 'SCHOOL_CUSTOM') NOT NULL DEFAULT 'OFFICIAL_SERIES',
    `sourceLabel` VARCHAR(191) NULL,
    `sourceVersion` VARCHAR(191) NULL,
    `ruleVersion` VARCHAR(191) NULL,
    `needsReview` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `cie_component_series_syllabus_code_uq`(`examSeriesId`, `syllabusCode`, `componentCode`),
    INDEX `CieSyllabusComponent_examBoardId_idx`(`examBoardId`),
    INDEX `CieSyllabusComponent_examSeriesId_idx`(`examSeriesId`),
    INDEX `CieSyllabusComponent_syllabusCode_idx`(`syllabusCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CieSyllabusComponent`
  ADD CONSTRAINT `CieSyllabusComponent_examBoardId_fkey`
  FOREIGN KEY (`examBoardId`) REFERENCES `ExamBoard`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `CieSyllabusComponent`
  ADD CONSTRAINT `CieSyllabusComponent_examSeriesId_fkey`
  FOREIGN KEY (`examSeriesId`) REFERENCES `ExamSeries`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;
