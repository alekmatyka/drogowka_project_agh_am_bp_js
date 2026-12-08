package DataModel;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;

import java.util.*;

public class LightsCalculator {
    static Random random = new Random(2137);
    static List<Integer> values = new ArrayList<>(List.of(-10, -5, 0, 5, 10));

    public static List<List<DefinedDirectionPhaseData>> augmentData(List<DefinedDirectionPhaseData> original,
                                                                    int sampleSize ) {
        List<List<DefinedDirectionPhaseData>> augmented = new ArrayList<>();
        while (augmented.size() < sampleSize) {
            List<DefinedDirectionPhaseData> current = new ArrayList<>();
            for (DefinedDirectionPhaseData data : original) {
                int duration = Math.max(10, data.duration() + values.get(random.nextInt(values.size())));
                current.add(new DefinedDirectionPhaseData(data.pass(), data.to(), duration));
            }
//            if (!augmented.contains(current)){
                augmented.add(current);
//            }
        }
        return augmented;
    }
}
