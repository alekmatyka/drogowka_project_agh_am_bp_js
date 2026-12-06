package util;

import DataModel.StreetModel;

import java.util.concurrent.Future;

public record SimulationParameters(Future<OptimalParameters> parameters, Integer indexOfParameters) {
}
