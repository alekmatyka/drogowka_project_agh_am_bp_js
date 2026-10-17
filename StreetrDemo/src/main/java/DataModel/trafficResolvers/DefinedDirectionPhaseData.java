package DataModel.trafficResolvers;

import org.apache.catalina.util.Introspection;

import java.util.List;

public record DefinedDirectionPhaseData(List<Integer> pass, List<Integer> to, int duration) {
}
