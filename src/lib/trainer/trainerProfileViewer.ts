import { AccountType } from "../../constants/accountType";

/** Viewer gates for expert profile — booking/favourites are trainee flows. */
export function trainerProfileViewerFlags(
  accountType: string | null | undefined
) {
  const isTrainerViewer = accountType === AccountType.TRAINER;
  const isTraineeViewer = accountType === AccountType.TRAINEE;
  return {
    isTrainerViewer,
    showBooking: !isTrainerViewer,
    showFavorite: isTraineeViewer,
  };
}
